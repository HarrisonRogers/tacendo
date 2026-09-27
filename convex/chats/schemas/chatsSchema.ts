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
  };
}
