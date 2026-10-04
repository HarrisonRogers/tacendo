import { ConvexError, v } from "convex/values";
import { mutation } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { requireActiveUser } from "../../lib/access";
import { assertBlob, assertWrappedKey, sameBlob } from "../../lib/ciphertext";
import { encryptedBlob } from "../../vaults/schemas/vaultsSchema";
import { MAX_ATTACHMENTS_PER_MESSAGE, deleteMessageAttachments } from "../lib/attachments";

const MAX_MESSAGES = 500;
const MAX_MESSAGE_BYTES = 512 * 1024;
const MAX_TITLE_BYTES = 1024;
const CHAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MESSAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
// An encrypted image: MAX_IMAGE_BYTES in src/lib/attachments.ts, plus the
// 16-byte GCM tag. Text files are smaller.
const MAX_ATTACHMENT_BYTES = 1_000_000 + 16;
// Error code for a save from an out-of-date copy; useEncryptedHistory checks it.
const STALE_HISTORY = "staleHistory";
// Error code for a message whose attachments are no longer saved (another
// device removed it); useEncryptedHistory uploads them again.
const MISSING_ATTACHMENTS = "missingAttachments";

// Saves one encrypted message at position `seq`, creating the chat on its
// first message. The conversation then ends at `seq`: later messages are
// removed, which is how regenerated replies replace old ones. Retrying with
// the same arguments is idempotent. `prevMessageId` must name the message
// saved at `seq - 1`, so a client whose copy is out of date (another device
// changed the chat) can't leave gaps; it saves its whole copy again instead.
//
// `attachments` lists the message's files in order. Each is either a new
// upload (from generateUploadUrl, with its IV) or null for one already saved
// with this message. Retrying with the same uploads is idempotent; a second
// upload of a file that's already saved is deleted.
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
      await ctx.db.patch("chats", chatId, { updatedAt: now });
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
      });
    }

    if (args.seq > 0) {
      const prev = await ctx.db
        .query("chatMessages")
        .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", chatId).eq("seq", args.seq - 1))
        .unique();
      if (!prev || prev.clientMessageId !== args.prevMessageId) {
        throw new ConvexError({ code: STALE_HISTORY });
      }
    }

    // Check every attachment first; a failure rolls back the whole save.
    const slots: {
      index: number;
      upload: (typeof attachments)[number];
      saved: Doc<"chatAttachments"> | null;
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
      } else if (!saved) {
        const file = await ctx.db.system.get("_storage", upload.storageId);
        if (!file || file.size < 16 || file.size > MAX_ATTACHMENT_BYTES || upload.iv.byteLength !== 12) {
          throw new ConvexError("Invalid encrypted data.");
        }
        // An upload can only be claimed once, by one attachment.
        const claimed = await ctx.db
          .query("chatAttachments")
          .withIndex("by_storageId", (q) => q.eq("storageId", upload.storageId))
          .unique();
        if (claimed) throw new ConvexError("Invalid encrypted data.");
      }
      slots.push({ index, upload, saved });
    }

    const replaced = await ctx.db
      .query("chatMessages")
      .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", chatId).gte("seq", args.seq))
      .take(MAX_MESSAGES);
    for (const message of replaced) {
      if (message.clientMessageId !== args.messageId) {
        await deleteMessageAttachments(ctx, chatId, message.clientMessageId);
        await ctx.db.delete("chatMessages", message._id);
      }
    }

    for (const { index, upload, saved } of slots) {
      if (upload === null) continue;
      if (saved) {
        // Already saved: a retry, or a second upload of the same file.
        if (
          saved.storageId !== upload.storageId &&
          (await ctx.db.system.get("_storage", upload.storageId)) &&
          !(await ctx.db
            .query("chatAttachments")
            .withIndex("by_storageId", (q) => q.eq("storageId", upload.storageId))
            .unique())
        ) {
          await ctx.storage.delete(upload.storageId);
        }
      } else {
        await ctx.db.insert("chatAttachments", {
          chatId,
          clientMessageId: args.messageId,
          index,
          storageId: upload.storageId,
          iv: upload.iv,
        });
      }
    }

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
