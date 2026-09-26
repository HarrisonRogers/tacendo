import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { findUserByPrivyId, markDeleted, reconcileUser } from "./lib/userRecords";

// Retries from Privy (Svix) stop well within this window.
const EVENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const PRUNE_BATCH_SIZE = 500;

export const isProcessed = internalQuery({
  args: { eventId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const event = await ctx.db
      .query("privyWebhookEvents")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .unique();
    return event !== null;
  },
});

// Applies one verified event and records its ID in the same transaction, so a
// retried delivery is applied at most once.
export const apply = internalMutation({
  args: {
    eventId: v.string(),
    deletedPrivyUserIds: v.array(v.string()),
    profiles: v.array(
      v.object({
        privyUserId: v.string(),
        found: v.boolean(),
        walletAddress: v.union(v.string(), v.null()),
        fetchedAt: v.number(),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const seen = await ctx.db
      .query("privyWebhookEvents")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .unique();
    if (seen) return null;

    for (const privyUserId of args.deletedPrivyUserIds) {
      const user = await findUserByPrivyId(ctx, privyUserId);
      if (user) await markDeleted(ctx, user);
    }

    // Users are created at login, not from events.
    for (const profile of args.profiles) {
      const user = await findUserByPrivyId(ctx, profile.privyUserId);
      if (!user) continue;
      if (!profile.found) await markDeleted(ctx, user);
      else await reconcileUser(ctx, user, profile.walletAddress, profile.fetchedAt);
    }

    await ctx.db.insert("privyWebhookEvents", { eventId: args.eventId });
    return null;
  },
});

export const pruneEvents = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - EVENT_RETENTION_MS;
    const expired = await ctx.db
      .query("privyWebhookEvents")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
      .take(PRUNE_BATCH_SIZE);
    for (const event of expired) {
      await ctx.db.delete("privyWebhookEvents", event._id);
    }
    if (expired.length === PRUNE_BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, internal.privyWebhooks.pruneEvents, {});
    }
    return null;
  },
});
