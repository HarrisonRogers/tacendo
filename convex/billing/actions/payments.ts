import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { action, internalAction } from "../../_generated/server";
import { fetchPrivyProfile } from "../../lib/privy";
import {
  chainFamily,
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

    const transactionId = normalizeTransactionId(args.network, args.transactionId);
    const payerAddress = normalizeAddress(args.network, args.payerAddress);
    if (!transactionId || !payerAddress) {
      throw new ConvexError("That transaction or wallet address is not valid.");
    }
    const { treasury } = networkConfig(args.network);

    const profile = await fetchPrivyProfile(identity.subject);
    if (!profile.found) throw new ConvexError("Sign in again to continue.");
    // Privy wallet addresses are the same on a chain's mainnet and testnet.
    const linked =
      chainFamily(args.network) === "solana" ? profile.solanaWallets : profile.ethereumWallets;
    if (!linked.some((address) => normalizeAddress(args.network, address) === payerAddress)) {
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

// Checks a pending payment on-chain and records the result. Transient RPC
// failures count as an attempt and are retried on the network's schedule.
export const verify = internalAction({
  args: { paymentId: v.id("billingPayments") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const payment = await ctx.runQuery(internal.billing.queries.payments.forVerification, {
      paymentId: args.paymentId,
    });
    if (!payment) return null;

    let check: Awaited<ReturnType<typeof checkTransfer>>;
    try {
      check = await checkTransfer(payment);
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
