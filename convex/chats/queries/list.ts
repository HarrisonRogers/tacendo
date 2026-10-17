import { ConvexError, v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { query } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { encryptedBlob } from "../../vaults/schemas/vaultsSchema";
import { MAX_ATTACHMENTS_PER_MESSAGE } from "../lib/attachments";

// Messages can be up to 512 KiB each, so a page stops early rather than read
// past the query limits; the client follows the cursor for the rest.
const MAX_MESSAGE_PAGE_ITEMS = 100;
const MAX_MESSAGE_PAGE_BYTES = 4 * 1024 * 1024;

// The caller's chats, most recently updated first.
export const chats = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({ chatId: v.string(), wrappedKey: encryptedBlob, title: encryptedBlob }),
  ),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    const result = await ctx.db
      .query("chats")
      .withIndex("by_ownerId_and_updatedAt", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((chat) => ({
        chatId: chat.clientChatId,
        wrappedKey: chat.wrappedKey,
        title: chat.title,
      })),
    };
  },
});

// One of the caller's chats by its client ID, for opening a chat that isn't in
// the loaded list (e.g. from a link). Another user's chat ID finds nothing.
export const chat = query({
  args: { chatId: v.string() },
  returns: v.union(v.object({ wrappedKey: encryptedBlob }), v.null()),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_ownerId_and_clientChatId", (q) =>
        q.eq("ownerId", user._id).eq("clientChatId", args.chatId),
      )
      .unique();
    return chat ? { wrappedKey: chat.wrappedKey } : null;
  },
});

// Messages in one of the caller's chats, in conversation order. The chat is
// looked up under the caller's ID, so another user's chat ID finds nothing.
// Each message lists its attachments in order, with a URL for downloading
// their ciphertext.
export const messages = query({
  args: { chatId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      messageId: v.string(),
      seq: v.number(),
      payload: encryptedBlob,
      attachments: v.array(
        v.object({ index: v.number(), iv: v.bytes(), url: v.union(v.string(), v.null()) }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_ownerId_and_clientChatId", (q) =>
        q.eq("ownerId", user._id).eq("clientChatId", args.chatId),
      )
      .unique();
    if (!chat) throw new ConvexError("Chat not found.");
    const result = await ctx.db
      .query("chatMessages")
      .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", chat._id))
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(args.paginationOpts.numItems, MAX_MESSAGE_PAGE_ITEMS),
        maximumBytesRead: MAX_MESSAGE_PAGE_BYTES,
      });
    const page = [];
    for (const message of result.page) {
      // Left over from an edit and still being deleted (see trimMessages).
      if (chat.lastSeq !== undefined && message.seq > chat.lastSeq) continue;
      const attachments = await ctx.db
        .query("chatAttachments")
        .withIndex("by_chatId_and_clientMessageId_and_index", (q) =>
          q.eq("chatId", chat._id).eq("clientMessageId", message.clientMessageId),
        )
        .take(MAX_ATTACHMENTS_PER_MESSAGE);
      page.push({
        messageId: message.clientMessageId,
        seq: message.seq,
        payload: message.payload,
        attachments: await Promise.all(
          attachments.map(async (attachment) => ({
            index: attachment.index,
            iv: attachment.iv,
            url: await ctx.storage.getUrl(attachment.storageId),
          })),
        ),
      });
    }
    return { ...result, page };
  },
});
