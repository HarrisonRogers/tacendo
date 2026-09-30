import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { billingSchema } from "./billing/schemas/billingSchema";
import { chatsSchema } from "./chats/schemas/chatsSchema";
import { usersSchema } from "./users/schemas/usersSchema";
import { vaultsSchema } from "./vaults/schemas/vaultsSchema";

export default defineSchema({
  ...usersSchema(),

  // Processed Privy webhook deliveries (svix-id), for deduplication.
  // Pruning cron is defined in crons.ts but not scheduled yet.
  privyWebhookEvents: defineTable({
    eventId: v.string(),
  }).index("by_eventId", ["eventId"]),

  ...vaultsSchema(),
  ...chatsSchema(),
  ...billingSchema(),
});
