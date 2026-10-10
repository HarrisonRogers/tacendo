import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { adjustAccount } from "../lib/accounts";
import { normalizeAddress, USD_NANOS_PER_BASE_UNIT, verifySchedule } from "../lib/networks";
import {
  billingAsset,
  billingNetwork,
  paymentFailureReason,
  paymentStatus,
} from "../schemas/billingSchema";

// Each pending payment costs up to maxAttempts RPC calls, so an owner may only
// have a few waiting at once. Real payments finalize within a minute.
const MAX_PENDING_PER_OWNER = 3;

async function assertCanAddPending(ctx: MutationCtx, ownerId: Id<"users">) {
  const pending = await ctx.db
    .query("billingPayments")
    .withIndex("by_ownerId_and_status", (q) =>
      q.eq("ownerId", ownerId).eq("status", "pending"),
    )
    .take(MAX_PENDING_PER_OWNER);
  if (pending.length >= MAX_PENDING_PER_OWNER) {
    throw new ConvexError(
      "You already have payments waiting to confirm. Try again in a few minutes.",
    );
  }
}

// Records a submitted transaction for the caller and schedules verification.
// The payer must be the wallet the caller signs in with.
export const record = internalMutation({
  args: {
    network: billingNetwork,
    asset: billingAsset,
    transactionId: v.string(),
    payerAddress: v.string(),
    recipientAddress: v.string(),
  },
  returns: v.object({ paymentId: v.id("billingPayments"), status: paymentStatus }),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    // Wallet addresses are the same on mainnet and devnet.
    if (normalizeAddress(user.walletAddress) !== args.payerAddress) {
      throw new ConvexError("Pay from the wallet you signed in with.");
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("billingPayments")
      .withIndex("by_network_and_transactionId", (q) =>
        q.eq("network", args.network).eq("transactionId", args.transactionId),
      )
      .unique();
    if (existing) {
      if (existing.ownerId !== user._id) {
        throw new ConvexError("This transaction has already been submitted.");
      }
      // A transaction that was slow to land can be checked again.
      if (existing.status === "failed" && existing.failureReason === "notFound") {
        await assertCanAddPending(ctx, user._id);
        await ctx.db.patch("billingPayments", existing._id, {
          status: "pending",
          verifyAttempts: 0,
          failureReason: undefined,
          updatedAt: now,
        });
        await ctx.scheduler.runAfter(0, internal.billing.actions.payments.verify, {
          paymentId: existing._id,
        });
        return { paymentId: existing._id, status: "pending" as const };
      }
      return { paymentId: existing._id, status: existing.status };
    }

    await assertCanAddPending(ctx, user._id);
    const paymentId = await ctx.db.insert("billingPayments", {
      ownerId: user._id,
      status: "pending",
      network: args.network,
      asset: args.asset,
      transactionId: args.transactionId,
      payerAddress: args.payerAddress,
      recipientAddress: args.recipientAddress,
      verifyAttempts: 0,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.billing.actions.payments.verify, { paymentId });
    return { paymentId, status: "pending" as const };
  },
});

// Applies one verification result. Credits at most once: only a "pending"
// payment changes, in the same transaction as the balance.
export const resolve = internalMutation({
  args: {
    paymentId: v.id("billingPayments"),
    outcome: v.union(
      v.object({ kind: v.literal("retry") }),
      v.object({ kind: v.literal("credit"), amountBaseUnits: v.int64() }),
      v.object({ kind: v.literal("fail"), reason: paymentFailureReason }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const payment = await ctx.db.get("billingPayments", args.paymentId);
    if (!payment || payment.status !== "pending") return null;
    const now = Date.now();
    const { outcome } = args;

    if (outcome.kind === "credit") {
      const creditUsdNanos = outcome.amountBaseUnits * USD_NANOS_PER_BASE_UNIT;
      await ctx.db.patch("billingPayments", payment._id, {
        status: "credited",
        amountBaseUnits: outcome.amountBaseUnits,
        creditUsdNanos,
        creditedAt: now,
        updatedAt: now,
      });
      await adjustAccount(ctx, payment.ownerId, { balance: creditUsdNanos, topUp: true });
      return null;
    }

    if (outcome.kind === "fail") {
      await ctx.db.patch("billingPayments", payment._id, {
        status: "failed",
        failureReason: outcome.reason,
        updatedAt: now,
      });
      return null;
    }

    const attempts = payment.verifyAttempts + 1;
    const schedule = verifySchedule(payment.network);
    if (attempts >= schedule.maxAttempts) {
      await ctx.db.patch("billingPayments", payment._id, {
        status: "failed",
        failureReason: "notFound",
        verifyAttempts: attempts,
        updatedAt: now,
      });
      return null;
    }
    await ctx.db.patch("billingPayments", payment._id, {
      verifyAttempts: attempts,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(schedule.delayMs, internal.billing.actions.payments.verify, {
      paymentId: payment._id,
    });
    return null;
  },
});
