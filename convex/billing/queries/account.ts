import { v } from "convex/values";
import { query } from "../../_generated/server";
import { getCurrentUser } from "../../lib/access";
import { findAccount } from "../lib/accounts";
import { usdNanos } from "../schemas/billingSchema";

// The caller's credit, in USD nanos. Zero until their first payment.
// topUpBalanceUsdNanos is the balance right after the latest top-up, or null.
export const get = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      balanceUsdNanos: usdNanos,
      reservedUsdNanos: usdNanos,
      availableUsdNanos: usdNanos,
      topUpBalanceUsdNanos: v.union(usdNanos, v.null()),
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user || user.status !== "active") return null;
    const account = await findAccount(ctx, user._id);
    const balance = account?.balanceUsdNanos ?? 0n;
    const reserved = account?.reservedUsdNanos ?? 0n;
    return {
      balanceUsdNanos: balance,
      reservedUsdNanos: reserved,
      availableUsdNanos: balance - reserved,
      topUpBalanceUsdNanos: account?.topUpBalanceUsdNanos ?? null,
    };
  },
});
