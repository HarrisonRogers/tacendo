import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { deleteMessageAttachments } from "./attachments";

// Positions run from 0 to MAX_MESSAGES - 1.
export const MAX_MESSAGES = 500;
export const MAX_MESSAGE_BYTES = 512 * 1024;

// Messages can be up to MAX_MESSAGE_BYTES each, so a transaction deletes at
// most this many (8 MiB) to stay well under the read limit.
export const DELETE_BATCH = 16;

// Deletes up to DELETE_BATCH messages from position `fromSeq` on, with their
// attachments, except `keepMessageId`. Returns true when more may remain.
export async function deleteMessagesFrom(
  ctx: MutationCtx,
  chatId: Id<"chats">,
  fromSeq: number,
  keepMessageId?: string,
) {
  const messages = await ctx.db
    .query("chatMessages")
    .withIndex("by_chatId_and_seq", (q) => q.eq("chatId", chatId).gte("seq", fromSeq))
    .take(DELETE_BATCH);
  for (const message of messages) {
    if (message.clientMessageId === keepMessageId) continue;
    await deleteMessageAttachments(ctx, chatId, message.clientMessageId);
    await ctx.db.delete("chatMessages", message._id);
  }
  return messages.length === DELETE_BATCH;
}
