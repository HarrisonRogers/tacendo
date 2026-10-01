import { v } from "convex/values";
import { internalQuery, query } from "../../_generated/server";
import { getCurrentUser } from "../../lib/access";
import {
  billingAsset,
  billingNetwork,
  paymentFailureReason,
  paymentStatus,
  usdNanos,
} from "../schemas/billingSchema";

const RECENT_LIMIT = 10;

// The caller's latest payments, newest first, for the billing screen.
export const recent = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("billingPayments"),
      _creationTime: v.number(),
      status: paymentStatus,
      network: billingNetwork,
      asset: billingAsset,
      transactionId: v.string(),
      creditUsdNanos: v.optional(usdNanos),
      failureReason: v.optional(paymentFailureReason),
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user || user.status !== "active") return [];
    const payments = await ctx.db
      .query("billingPayments")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(RECENT_LIMIT);
    return payments.map((payment) => ({
      _id: payment._id,
      _creationTime: payment._creationTime,
      status: payment.status,
      network: payment.network,
      asset: payment.asset,
      transactionId: payment.transactionId,
      creditUsdNanos: payment.creditUsdNanos,
      failureReason: payment.failureReason,
    }));
  },
});

// A pending payment's on-chain details, or null once it is resolved.
export const forVerification = internalQuery({
  args: { paymentId: v.id("billingPayments") },
  returns: v.union(
    v.null(),
    v.object({
      network: billingNetwork,
      asset: billingAsset,
      transactionId: v.string(),
      payerAddress: v.string(),
      recipientAddress: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const payment = await ctx.db.get("billingPayments", args.paymentId);
    if (!payment || payment.status !== "pending") return null;
    return {
      network: payment.network,
      asset: payment.asset,
      transactionId: payment.transactionId,
      payerAddress: payment.payerAddress,
      recipientAddress: payment.recipientAddress,
    };
  },
});
