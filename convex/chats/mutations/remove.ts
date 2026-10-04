import { v } from "convex/values";
import { internalMutation, mutation } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { requireActiveUser } from "../../lib/access";

// Messages can be up to 512 KiB each, so delete a few per transaction.
const DELETE_BATCH = 16;

// Deletes one of the caller's chats. The chat disappears from the list right
// away; its attachments and messages are deleted in batches afterwards. Deleting a chat that
// doesn't exist (or was already deleted) does nothing.
export const deleteChat = mutation({
  args: { chatId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_ownerId_and_clientChatId", (q) =>
        q.eq("ownerId", user._id).eq("clientChatId", args.chatId),
      )
      .unique();
    if (!chat) return null;
    await ctx.db.delete("chats", chat._id);
    await ctx.scheduler.runAfter(0, internal.chats.mutations.remove.deleteMessages, {
      chatId: chat._id,
    });
    return null;
  },
});

export const deleteMessages = internalMutation({
  args: { chatId: v.id("chats") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const attachments = await ctx.db
      .query("chatAttachments")
      .withIndex("by_chatId_and_clientMessageId_and_index", (q) => q.eq("chatId", args.chatId))
      .take(DELETE_BATCH);
    if (attachments.length) {
      for (const attachment of attachments) {
        await ctx.storage.delete(attachment.storageId);
        await ctx.db.delete("chatAttachments", attachment._id);
      }
      await ctx.scheduler.runAfter(0, internal.chats.mutations.remove.deleteMessages, args);
      return null;
    }

    const messages = await ctx.db
      .query("chatMessages")
      .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", args.chatId))
      .take(DELETE_BATCH);
    for (const message of messages) {
      await ctx.db.delete("chatMessages", message._id);
    }
    if (messages.length === DELETE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.chats.mutations.remove.deleteMessages, args);
    }
    return null;
  },
});
