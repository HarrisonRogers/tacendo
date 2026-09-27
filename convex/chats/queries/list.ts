import { ConvexError, v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { query } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { encryptedBlob } from "../../vaults/schemas/vaultsSchema";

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

// Messages in one of the caller's chats, in conversation order. The chat is
// looked up under the caller's ID, so another user's chat ID finds nothing.
export const messages = query({
  args: { chatId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({ messageId: v.string(), seq: v.number(), payload: encryptedBlob }),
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
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((message) => ({
        messageId: message.clientMessageId,
        seq: message.seq,
        payload: message.payload,
      })),
    };
  },
});
