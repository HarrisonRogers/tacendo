import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { action, internalAction } from "../../_generated/server";
import { fetchPrivyProfile } from "../../lib/privy";
import {
  isAccepted,
  networkConfig,
  normalizeAddress,
  normalizeTransactionId,
} from "../lib/networks";
import { checkTransfer } from "../lib/transfers";
import { billingAsset, billingNetwork, paymentStatus } from "../schemas/billingSchema";

// Called by the client after the wallet sends a transfer to the treasury.
// The payer must be a wallet on that network linked to the caller's Privy
// account; Privy lets a wallet belong to only one account, so this ties the
// payment to the user without memos or payment intents.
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

    const profile = await fetchPrivyProfile(identity.subject);
    if (!profile.found) throw new ConvexError("Sign in again to continue.");
    // Privy wallet addresses are the same on mainnet and devnet.
    if (!profile.solanaWallets.some((address) => normalizeAddress(address) === payerAddress)) {
      throw new ConvexError("Pay from a wallet linked to your account.");
    }

    return await ctx.runMutation(internal.billing.mutations.payments.record, {
      privyUserId: identity.subject,
      network: args.network,
      asset: args.asset,
      transactionId,
      payerAddress,
      recipientAddress: treasury,
    });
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
