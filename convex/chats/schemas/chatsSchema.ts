import { defineTable } from "convex/server";
import { v } from "convex/values";
import { encryptedBlob } from "../../vaults/schemas/vaultsSchema";

export function chatsSchema() {
  return {
    // Titles and keys are ciphertext. Ownership, IDs, timestamps and sizes
    // stay visible to the backend.
    chats: defineTable({
      ownerId: v.id("users"),
      // Client-generated UUID, bound into every ciphertext for this chat.
      clientChatId: v.string(),
      wrappedKey: encryptedBlob,
      title: encryptedBlob,
      updatedAt: v.number(),
      // Position of the last message. Messages past it are left over from an
      // edit and are being deleted in batches; readers skip them. Unset on
      // chats last saved before this field existed.
      lastSeq: v.optional(v.number()),
    })
      .index("by_ownerId_and_clientChatId", ["ownerId", "clientChatId"])
      .index("by_ownerId_and_updatedAt", ["ownerId", "updatedAt"]),

    chatMessages: defineTable({
      chatId: v.id("chats"),
      clientMessageId: v.string(),
      // Position in the conversation, bound into the ciphertext.
      seq: v.number(),
      payload: encryptedBlob,
    })
      .index("by_chatId_and_clientMessageId", ["chatId", "clientMessageId"])
      .index("by_chatId_and_seq", ["chatId", "seq"]),

    // A file attached to a message. Its ciphertext is in file storage; the
    // IV is kept here. Saved with the message and deleted with it.
    chatAttachments: defineTable({
      chatId: v.id("chats"),
      clientMessageId: v.string(),
      // Position among the message's files, bound into the ciphertext.
      index: v.number(),
      storageId: v.id("_storage"),
      iv: v.bytes(),
    })
      .index("by_chatId_and_clientMessageId_and_index", ["chatId", "clientMessageId", "index"])
      .index("by_storageId", ["storageId"]),

    // An uploaded file not yet saved with a message. Only its owner can save
    // it; one left unsaved expires (see expireUploads in
    // ../mutations/upload.ts).
    chatUploads: defineTable({
      ownerId: v.id("users"),
      storageId: v.id("_storage"),
    })
      .index("by_ownerId", ["ownerId"])
      .index("by_storageId", ["storageId"]),
  };
}
