import type { Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";

export async function findAccount(ctx: QueryCtx | MutationCtx, ownerId: Id<"users">) {
  return await ctx.db
    .query("billingAccounts")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .unique();
}

// Applies balance and reservation changes. Call only from the mutation that
// writes the payment or usage row causing the change. The balance may go
// slightly negative when a reply costs more than its estimate; the next
// reservation is then refused until the user tops up. `topUp` marks a
// credited payment, resetting the usage bar's full mark to the new balance.
export async function adjustAccount(
  ctx: MutationCtx,
  ownerId: Id<"users">,
  change: { balance?: bigint; reserved?: bigint; topUp?: boolean },
) {
  const account = await findAccount(ctx, ownerId);
  const balance = (account?.balanceUsdNanos ?? 0n) + (change.balance ?? 0n);
  const reserved = (account?.reservedUsdNanos ?? 0n) + (change.reserved ?? 0n);
  if (reserved < 0n) {
    // Releasing more than was held means the running total drifted from the
    // owner's "reserved" usage rows. IDs and amounts only; never chat data.
    console.warn(
      `billingAccounts reservedUsdNanos would go negative for ${ownerId}: ${reserved}; clamped to 0.`,
    );
  }
  const fields = {
    balanceUsdNanos: balance,
    reservedUsdNanos: reserved > 0n ? reserved : 0n,
    ...(change.topUp ? { topUpBalanceUsdNanos: balance } : {}),
    updatedAt: Date.now(),
  };
  if (account) {
    await ctx.db.patch("billingAccounts", account._id, fields);
  } else {
    await ctx.db.insert("billingAccounts", { ownerId, ...fields });
  }
}
