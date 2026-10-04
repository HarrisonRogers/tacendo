import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { getCurrentUser } from "../../lib/access";

// Uploads a user can have waiting to be saved. A message has at most 4 files,
// so this allows several sends in flight.
const MAX_PENDING_UPLOADS = 32;
// An upload not saved with a message within this long is deleted.
const UPLOAD_TTL_MS = 60 * 60 * 1000;
const EXPIRE_BATCH = 100;

// Records a file just stored by the upload endpoint in convex/http.ts as the
// caller's. The endpoint deletes the file unless this returns "recorded".
// saveMessage in ./save.ts claims it.
export const recordUpload = internalMutation({
  args: { storageId: v.id("_storage") },
  returns: v.union(v.literal("recorded"), v.literal("forbidden"), v.literal("tooMany")),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!user || user.status !== "active") return "forbidden";
    const pending = await ctx.db
      .query("chatUploads")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id))
      .take(MAX_PENDING_UPLOADS);
    if (pending.length >= MAX_PENDING_UPLOADS) return "tooMany";
    await ctx.db.insert("chatUploads", { ownerId: user._id, storageId: args.storageId });
    return "recorded";
  },
});

// Deletes uploads that were never saved with a message. Run by crons.ts.
export const expireUploads = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("chatUploads")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - UPLOAD_TTL_MS))
      .take(EXPIRE_BATCH);
    for (const upload of expired) {
      await ctx.storage.delete(upload.storageId);
      await ctx.db.delete("chatUploads", upload._id);
    }
    if (expired.length === EXPIRE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.chats.mutations.upload.expireUploads, {});
    }
    return null;
  },
});
