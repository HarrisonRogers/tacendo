import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { markDeleted, reconcileUser } from "../../lib/userRecords";
import { userStatus } from "../schemas/usersSchema";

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
