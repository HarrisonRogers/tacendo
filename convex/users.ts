import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, query } from "./_generated/server";
import { getCurrentUser } from "./lib/access";
import { eligibleWallet, fetchPrivyProfile } from "./lib/privy";
import { markDeleted, reconcileUser } from "./lib/userRecords";
import { userStatus } from "./schema";

// Provisions the caller's user record from their verified Privy profile.
// Takes no arguments: identity and wallet are never client-supplied.
export const sync = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in with your Solana wallet.");

    const fetchedAt = Date.now();
    const profile = await fetchPrivyProfile(identity.subject);
    const status: "active" | "ineligible" | "deleted" | null =
      await ctx.runMutation(internal.users.upsert, {
        tokenIdentifier: identity.tokenIdentifier,
        privyUserId: identity.subject,
        found: profile.found,
        walletAddress: eligibleWallet(profile),
        fetchedAt,
      });
    if (status === "deleted") {
      throw new ConvexError("This account has been deleted. Sign out and sign in again.");
    }
    if (status !== "active") {
      throw new ConvexError(
        "This account needs exactly one linked Solana wallet. Sign out and sign in again.",
      );
    }
    return null;
  },
});

export const upsert = internalMutation({
  args: {
    tokenIdentifier: v.string(),
    privyUserId: v.string(),
    found: v.boolean(),
    walletAddress: v.union(v.string(), v.null()),
    fetchedAt: v.number(),
  },
  returns: v.union(userStatus, v.null()),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_tokenIdentifier", (q) =>
        q.eq("tokenIdentifier", args.tokenIdentifier),
      )
      .unique();

    if (!existing) {
      if (!args.found || args.walletAddress === null) return null;
      await ctx.db.insert("users", {
        tokenIdentifier: args.tokenIdentifier,
        privyUserId: args.privyUserId,
        walletAddress: args.walletAddress,
        walletChainType: "solana",
        status: "active",
        updatedAt: Date.now(),
        profileFetchedAt: args.fetchedAt,
      });
      return "active";
    }

    if (!args.found) {
      await markDeleted(ctx, existing);
      return "deleted";
    }
    return await reconcileUser(ctx, existing, args.walletAddress, args.fetchedAt);
  },
});

export const current = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      walletAddress: v.string(),
      status: userStatus,
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return { _id: user._id, walletAddress: user.walletAddress, status: user.status };
  },
});
