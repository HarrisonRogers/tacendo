import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { chatsSchema } from "./chats/schemas/chatsSchema";
import { vaultsSchema } from "./vaults/schemas/vaultsSchema";

export const userStatus = v.union(
  v.literal("active"),
  v.literal("ineligible"),
  v.literal("deleted"),
);

export default defineSchema({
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
  })
    .index("by_tokenIdentifier", ["tokenIdentifier"])
    .index("by_privyUserId", ["privyUserId"]),

  // Processed Privy webhook deliveries (svix-id), for deduplication.
  // Pruning cron is defined in crons.ts but not scheduled yet.
  privyWebhookEvents: defineTable({
    eventId: v.string(),
  }).index("by_eventId", ["eventId"]),

  ...vaultsSchema(),
  ...chatsSchema(),
});
