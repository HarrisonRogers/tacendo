import { defineTable } from "convex/server";
import { v } from "convex/values";

// "ineligible" only appears on accounts last updated under Privy sign-in; the
// next wallet sign-in makes them active again.
export const userStatus = v.union(
  v.literal("active"),
  v.literal("ineligible"),
  v.literal("deleted"),
);

export function usersSchema() {
  return {
    // Reference users._id from any future user-owned data (e.g. chats).
    // Convex Auth's authAccounts row (provider "solana", the address as
    // providerAccountId) is what signs a wallet in to this user.
    users: defineTable({
      // The verified Solana wallet that signs in to this account; case
      // preserved. One wallet per account.
      walletAddress: v.string(),
      walletChainType: v.literal("solana"),
      status: userStatus,
      updatedAt: v.number(),
      // Phala model ID selected when the workspace opens. Unset means the app
      // default. Not checked against the catalog, which may change.
      defaultModel: v.optional(v.string()),
      // Left over from Privy sign-in on accounts created before the switch.
      // Never read; drop them once those rows are cleaned up.
      tokenIdentifier: v.optional(v.string()),
      privyUserId: v.optional(v.string()),
      profileFetchedAt: v.optional(v.number()),
    }).index("by_walletAddress", ["walletAddress"]),

    // Sign-in nonces already used, so a signed sign-in message can't be
    // replayed. Rows are written only after a valid wallet signature and are
    // pruned once their challenge has expired (see crons.ts).
    signInNonces: defineTable({
      nonce: v.string(),
      expiresAt: v.number(),
    })
      .index("by_nonce", ["nonce"])
      .index("by_expiresAt", ["expiresAt"]),
  };
}
