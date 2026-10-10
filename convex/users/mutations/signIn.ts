import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../../_generated/server";
import { SOLANA_PROVIDER } from "../lib/solanaSignIn";

const PRUNE_BATCH_SIZE = 500;

// The user a wallet signs in to, created on first sign-in. Accounts from
// before Convex Auth are found by their wallet address and linked once.
async function userForWallet(ctx: MutationCtx, address: string): Promise<Id<"users">> {
  const account = await ctx.db
    .query("authAccounts")
    .withIndex("providerAndAccountId", (q) =>
      q.eq("provider", SOLANA_PROVIDER).eq("providerAccountId", address),
    )
    .unique();
  if (account) {
    const user = await ctx.db.get("users", account.userId);
    if (!user || user.status === "deleted") {
      throw new ConvexError("This account has been deleted.");
    }
    if (user.status !== "active") {
      await ctx.db.patch("users", user._id, { status: "active", updatedAt: Date.now() });
    }
    return user._id;
  }

  const now = Date.now();
  // A wallet belonged to at most one Privy account, so at most one
  // non-deleted user can hold it.
  const legacy = (
    await ctx.db
      .query("users")
      .withIndex("by_walletAddress", (q) => q.eq("walletAddress", address))
      .take(10)
  ).find((user) => user.status !== "deleted");
  let userId: Id<"users">;
  if (legacy) {
    userId = legacy._id;
    if (legacy.status !== "active") {
      await ctx.db.patch("users", userId, { status: "active", updatedAt: now });
    }
  } else {
    userId = await ctx.db.insert("users", {
      walletAddress: address,
      walletChainType: "solana",
      status: "active",
      updatedAt: now,
    });
  }
  await ctx.db.insert("authAccounts", {
    userId,
    provider: SOLANA_PROVIDER,
    providerAccountId: address,
  });
  return userId;
}

// Called by the "solana" provider in convex/auth.ts after the signature has
// been verified. Uses up the nonce and resolves the user in one transaction,
// so a replayed signature can never start a second session.
export const completeSignIn = internalMutation({
  args: { address: v.string(), nonce: v.string(), expiresAt: v.number() },
  returns: v.id("users"),
  handler: async (ctx, args) => {
    const used = await ctx.db
      .query("signInNonces")
      .withIndex("by_nonce", (q) => q.eq("nonce", args.nonce))
      .unique();
    if (used) throw new ConvexError("Sign-in failed. Please try again.");
    await ctx.db.insert("signInNonces", { nonce: args.nonce, expiresAt: args.expiresAt });
    return await userForWallet(ctx, args.address);
  },
});

// Deletes used nonces whose challenge has expired; an expired challenge is
// refused before its nonce is checked. Run by crons.ts.
export const pruneNonces = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("signInNonces")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now()))
      .take(PRUNE_BATCH_SIZE);
    for (const row of expired) {
      await ctx.db.delete("signInNonces", row._id);
    }
    if (expired.length === PRUNE_BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, internal.users.mutations.signIn.pruneNonces, {});
    }
    return null;
  },
});
