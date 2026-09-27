import { defineTable } from "convex/server";
import { v } from "convex/values";

export const userStatus = v.union(
  v.literal("active"),
  v.literal("ineligible"),
  v.literal("deleted"),
);

export function usersSchema() {
  return {
    // Reference users._id from any future user-owned data (e.g. chats).
    users: defineTable({
      tokenIdentifier: v.string(),
      privyUserId: v.string(),
      // Verified external Solana wallet; case preserved. Historical metadata
      // once the account is inactive, never authorization evidence.
      walletAddress: v.string(),
      walletChainType: v.literal("solana"),
      status: userStatus,
      updatedAt: v.number(),
      // When the most recently applied Privy profile read started.
      profileFetchedAt: v.optional(v.number()),
      // Phala model ID selected when the workspace opens. Unset means the app
      // default. Not checked against the catalog, which may change.
      defaultModel: v.optional(v.string()),
    })
      .index("by_tokenIdentifier", ["tokenIdentifier"])
      .index("by_privyUserId", ["privyUserId"]),
  };
}
