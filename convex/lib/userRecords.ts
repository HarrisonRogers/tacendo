import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export type UserStatus = Doc<"users">["status"];

export async function findUserByPrivyId(ctx: MutationCtx, privyUserId: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_privyUserId", (q) => q.eq("privyUserId", privyUserId))
    .unique();
}

// Deletion is terminal and takes precedence over any sync or event.
export async function markDeleted(ctx: MutationCtx, user: Doc<"users">) {
  if (user.status === "deleted") return;
  await ctx.db.patch("users", user._id, { status: "deleted", updatedAt: Date.now() });
}

// Applies a Privy profile read taken at `fetchedAt`. Reads older than the last
// applied one are ignored, so a slow login sync or delayed event cannot undo a
// newer change. An account never silently moves to a different wallet.
export async function reconcileUser(
  ctx: MutationCtx,
  user: Doc<"users">,
  walletAddress: string | null,
  fetchedAt: number,
): Promise<UserStatus> {
  if (user.status === "deleted") return "deleted";
  if (user.profileFetchedAt !== undefined && fetchedAt < user.profileFetchedAt) {
    return user.status;
  }
  const status: UserStatus =
    walletAddress !== null && walletAddress === user.walletAddress
      ? "active"
      : "ineligible";
  await ctx.db.patch("users", user._id, {
    profileFetchedAt: fetchedAt,
    ...(status !== user.status ? { status, updatedAt: Date.now() } : {}),
  });
  return status;
}
