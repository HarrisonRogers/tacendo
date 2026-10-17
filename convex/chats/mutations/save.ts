import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import { mutation } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { requireActiveUser } from "../../lib/access";
import { assertBlob, assertWrappedKey, sameBlob } from "../../lib/ciphertext";
import { encryptedBlob } from "../../vaults/schemas/vaultsSchema";
import { MAX_ATTACHMENTS_PER_MESSAGE, deleteMessageAttachments } from "../lib/attachments";
import { MAX_MESSAGE_BYTES, MAX_MESSAGES, deleteMessagesFrom } from "../lib/messages";

const MAX_TITLE_BYTES = 1024;
const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MESSAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
// Error code for a save from an out-of-date copy; useEncryptedHistory checks it.
const STALE_HISTORY = "staleHistory";
// Error code for a message whose files must be uploaded again: one already
// saved was removed (by another device), or a new upload expired or isn't the
// caller's. useEncryptedHistory uploads them again.
const MISSING_ATTACHMENTS = "missingAttachments";

// Saves one encrypted message at position `seq`, creating the chat on its
// first message. The conversation then ends at `seq`: later messages are
// removed, which is how regenerated replies replace old ones. A few are
// removed here and the rest by trimMessages, so editing early in a long chat
// stays within the read limit. Retrying with
// the same arguments is idempotent. `prevMessageId` must name the message
// saved at `seq - 1`, so a client whose copy is out of date (another device
// changed the chat) can't leave gaps; it saves its whole copy again instead.
//
// `attachments` lists the message's files in order. Each is either one of
// the caller's uploads (from the upload endpoint in convex/http.ts, with its
// IV) or null for one already saved with this message. Retrying with the same
// uploads is idempotent; a second upload of a file that's already saved is
// deleted, and saved files past the end of the list are removed.
export const saveMessage = mutation({
  args: {
    chatId: v.string(),
    // Required only when the chat doesn't exist yet.
    newChat: v.optional(v.object({ wrappedKey: encryptedBlob, title: encryptedBlob })),
    messageId: v.string(),
    seq: v.number(),
    // Required when `seq` is above 0.
    prevMessageId: v.optional(v.string()),
    payload: encryptedBlob,
    attachments: v.optional(
      v.array(v.union(v.object({ storageId: v.id("_storage"), iv: v.bytes() }), v.null())),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    if (
      !CHAT_ID.test(args.chatId) ||
      !MESSAGE_ID.test(args.messageId) ||
      !Number.isInteger(args.seq) ||
      args.seq < 0 ||
      args.seq >= MAX_MESSAGES
    ) {
      throw new ConvexError("Invalid message.");
    }
    assertBlob(args.payload, MAX_MESSAGE_BYTES);
    const attachments = args.attachments ?? [];
    const uploads = attachments.flatMap((upload) => (upload ? [upload.storageId] : []));
    if (attachments.length > MAX_ATTACHMENTS_PER_MESSAGE || new Set(uploads).size !== uploads.length) {
      throw new ConvexError("Invalid message.");
    }

    const now = Date.now();
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_ownerId_and_clientChatId", (q) =>
        q.eq("ownerId", user._id).eq("clientChatId", args.chatId),
      )
      .unique();
    let chatId: Id<"chats">;
    if (chat) {
      // A retried create must carry the same key, or its messages would be
      // unreadable.
      if (args.newChat && !sameBlob(chat.wrappedKey, args.newChat.wrappedKey)) {
        throw new ConvexError("This chat already exists.");
      }
      chatId = chat._id;
      await ctx.db.patch("chats", chatId, { updatedAt: now, lastSeq: args.seq });
    } else {
      if (!args.newChat) throw new ConvexError("Chat not found.");
      assertWrappedKey(args.newChat.wrappedKey);
      assertBlob(args.newChat.title, MAX_TITLE_BYTES);
      chatId = await ctx.db.insert("chats", {
        ownerId: user._id,
        clientChatId: args.chatId,
        wrappedKey: args.newChat.wrappedKey,
        title: args.newChat.title,
        updatedAt: now,
        lastSeq: args.seq,
      });
    }

    if (args.seq > 0) {
      const prev = await ctx.db
        .query("chatMessages")
        .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", chatId).eq("seq", args.seq - 1))
        .unique();
      // A message past the chat's end is left over from an edit and still
      // being deleted, so it can't be built on.
      const pastEnd = chat?.lastSeq !== undefined && args.seq - 1 > chat.lastSeq;
      if (!prev || prev.clientMessageId !== args.prevMessageId || pastEnd) {
        throw new ConvexError({ code: STALE_HISTORY });
      }
    }

    // Check every attachment first; a failure rolls back the whole save.
    // Collects the caller's uploads to save, or to discard where the file is
    // already saved.
    const slots: {
      index: number;
      iv: ArrayBuffer;
      saved: Doc<"chatAttachments"> | null;
      pending: Doc<"chatUploads">;
    }[] = [];
    for (const [index, upload] of attachments.entries()) {
      const saved = await ctx.db
        .query("chatAttachments")
        .withIndex("by_chatId_and_clientMessageId_and_index", (q) =>
          q.eq("chatId", chatId).eq("clientMessageId", args.messageId).eq("index", index),
        )
        .unique();
      if (upload === null) {
        if (!saved) throw new ConvexError({ code: MISSING_ATTACHMENTS });
        continue;
      }
      // Already saved with this upload: a retry.
      if (saved?.storageId === upload.storageId) continue;
      // An upload stays pending until it's saved, so it can be saved once.
      const pending = await ctx.db
        .query("chatUploads")
        .withIndex("by_storageId", (q) => q.eq("storageId", upload.storageId))
        .unique();
      const owned = pending?.ownerId === user._id ? pending : null;
      if (!saved) {
        if (!owned) throw new ConvexError({ code: MISSING_ATTACHMENTS });
        // The upload endpoint has already checked the file's size.
        if (upload.iv.byteLength !== 12) throw new ConvexError("Invalid encrypted data.");
      }
      // Otherwise a second upload of a file already saved, discarded below
      // if it's the caller's.
      if (owned) slots.push({ index, iv: upload.iv, saved, pending: owned });
    }

    if (await deleteMessagesFrom(ctx, chatId, args.seq, args.messageId)) {
      await ctx.scheduler.runAfter(0, internal.chats.mutations.remove.trimMessages, { chatId });
    }

    for (const { index, iv, saved, pending } of slots) {
      if (saved) {
        await ctx.storage.delete(pending.storageId);
      } else {
        await ctx.db.insert("chatAttachments", {
          chatId,
          clientMessageId: args.messageId,
          index,
          storageId: pending.storageId,
          iv,
        });
      }
      await ctx.db.delete("chatUploads", pending._id);
    }
    await deleteMessageAttachments(ctx, chatId, args.messageId, attachments.length);

    const existing = await ctx.db
      .query("chatMessages")
      .withIndex("by_chatId_and_clientMessageId", (q) =>
        q.eq("chatId", chatId).eq("clientMessageId", args.messageId),
      )
      .unique();
    if (existing) {
      await ctx.db.patch("chatMessages", existing._id, { seq: args.seq, payload: args.payload });
    } else {
      await ctx.db.insert("chatMessages", {
        chatId,
        clientMessageId: args.messageId,
        seq: args.seq,
        payload: args.payload,
      });
    }
    return null;
  },
});
