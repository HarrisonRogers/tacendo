import { ConvexError, v } from "convex/values";
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { action, internalAction } from "../../_generated/server";
import {
  isAccepted,
  networkConfig,
  normalizeAddress,
  normalizeTransactionId,
  tokenAddress,
} from "../lib/networks";
import { checkTransfer, rpc } from "../lib/transfers";
import { billingAsset, billingNetwork, paymentStatus } from "../schemas/billingSchema";

// Called by the client after the wallet sends a transfer to the treasury.
// The payer must be the wallet the caller signs in with (checked in
// record); a wallet signs in to only one account, so this ties the payment to
// the user without memos or payment intents.
export const submit = action({
  args: {
    network: billingNetwork,
    asset: billingAsset,
    transactionId: v.string(),
    payerAddress: v.string(),
  },
  returns: v.object({ paymentId: v.id("billingPayments"), status: paymentStatus }),
  handler: async (
    ctx,
    args,
  ): Promise<{ paymentId: Id<"billingPayments">; status: "pending" | "credited" | "failed" }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in with your Solana wallet.");
    if (!isAccepted(args.network, args.asset)) {
      throw new ConvexError("That token or network isn’t accepted here.");
    }

    const transactionId = normalizeTransactionId(args.transactionId);
    const payerAddress = normalizeAddress(args.payerAddress);
    if (!transactionId || !payerAddress) {
      throw new ConvexError("That transaction or wallet address is not valid.");
    }
    const { treasury } = networkConfig();

    return await ctx.runMutation(internal.billing.mutations.payments.record, {
      network: args.network,
      asset: args.asset,
      transactionId,
      payerAddress,
      recipientAddress: treasury,
    });
  },
});

const tokenAccount = z.object({
  value: z
    .object({
      data: z.object({
        parsed: z.object({
          info: z.object({
            mint: z.string(),
            owner: z.string(),
            tokenAmount: z.object({ amount: z.string() }),
          }),
        }),
      }),
    })
    .nullable(),
});

const latestBlockhash = z.object({
  value: z.object({ blockhash: z.string(), lastValidBlockHeight: z.number() }),
});

// What the client needs to build a top-up transfer: the payer's balance in
// their token account and a recent blockhash. Read through the deployment's
// RPC because Solana's public mainnet endpoint refuses browser requests.
export const prepare = action({
  args: {
    network: billingNetwork,
    asset: billingAsset,
    payerAddress: v.string(),
    // The payer's associated token account for the asset, derived by the client.
    sourceAccount: v.string(),
  },
  returns: v.object({
    balanceBaseUnits: v.int64(),
    blockhash: v.string(),
    lastValidBlockHeight: v.int64(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in with your Solana wallet.");
    const mint = tokenAddress(args.network, args.asset);
    if (!mint || !isAccepted(args.network, args.asset)) {
      throw new ConvexError("That token or network isn’t accepted here.");
    }
    const payerAddress = normalizeAddress(args.payerAddress);
    const sourceAccount = normalizeAddress(args.sourceAccount);
    if (!payerAddress || !sourceAccount) {
      throw new ConvexError("That wallet address is not valid.");
    }

    const { rpcUrl } = networkConfig();
    let account: z.infer<typeof tokenAccount>;
    let latest: z.infer<typeof latestBlockhash>;
    try {
      [account, latest] = await Promise.all([
        rpc(rpcUrl, "getAccountInfo", [
          sourceAccount,
          { commitment: "confirmed", encoding: "jsonParsed" },
        ]).then((result) => tokenAccount.parse(result)),
        rpc(rpcUrl, "getLatestBlockhash", [{ commitment: "confirmed" }]).then((result) =>
          latestBlockhash.parse(result),
        ),
      ]);
    } catch {
      throw new ConvexError("Couldn’t reach the Solana network. Please retry.");
    }

    // A missing account, or one that isn't the payer's for this mint, holds
    // nothing the transfer can spend.
    const info = account.value?.data.parsed.info;
    const balanceBaseUnits =
      info && info.mint === mint && info.owner === payerAddress
        ? BigInt(info.tokenAmount.amount)
        : 0n;
    return {
      balanceBaseUnits,
      blockhash: latest.value.blockhash,
      lastValidBlockHeight: BigInt(latest.value.lastValidBlockHeight),
    };
  },
});

// How long to wait before re-checking when this deployment's network env vars
// are missing.
const CONFIG_RETRY_MS = 60_000;

// Checks a pending payment on-chain and records the result. Transient RPC
// failures count as an attempt and are retried on the network's schedule.
export const verify = internalAction({
  args: { paymentId: v.id("billingPayments") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const payment = await ctx.runQuery(internal.billing.queries.payments.forVerification, {
      paymentId: args.paymentId,
    });
    if (!payment) return null;

    // Missing config is not the payer's fault: log it and wait without using
    // up attempts, so the payment verifies once the env vars are fixed.
    let rpcUrl: string;
    try {
      rpcUrl = networkConfig().rpcUrl;
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Billing network config is missing.");
      await ctx.scheduler.runAfter(CONFIG_RETRY_MS, internal.billing.actions.payments.verify, args);
      return null;
    }

    let check: Awaited<ReturnType<typeof checkTransfer>>;
    try {
      check = await checkTransfer(payment, rpcUrl);
    } catch {
      check = { kind: "pending" };
    }
    await ctx.runMutation(internal.billing.mutations.payments.resolve, {
      paymentId: args.paymentId,
      outcome:
        check.kind === "paid"
          ? { kind: "credit", amountBaseUnits: check.amountBaseUnits }
          : check.kind === "invalid"
            ? { kind: "fail", reason: "invalidTransfer" }
            : { kind: "retry" },
    });
    return null;
  },
});
