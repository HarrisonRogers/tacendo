import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";

// A message has at most this many files (MAX_ATTACHMENTS_PER_MESSAGE in
// src/lib/attachments.ts).
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

// Deletes a message's attachments and their stored ciphertext.
export async function deleteMessageAttachments(
  ctx: MutationCtx,
  chatId: Id<"chats">,
  clientMessageId: string,
) {
  const attachments = await ctx.db
    .query("chatAttachments")
    .withIndex("by_chatId_and_clientMessageId_and_index", (q) =>
      q.eq("chatId", chatId).eq("clientMessageId", clientMessageId),
    )
    .take(MAX_ATTACHMENTS_PER_MESSAGE);
  for (const attachment of attachments) {
    await ctx.storage.delete(attachment.storageId);
    await ctx.db.delete("chatAttachments", attachment._id);
  }
}
