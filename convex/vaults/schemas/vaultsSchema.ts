import { defineTable } from "convex/server";
import { v } from "convex/values";

// AES-256-GCM output from the browser. The server never holds a key that can
// open it; see src/lib/vaultCrypto.ts.
export const encryptedBlob = v.object({
  v: v.literal(1),
  iv: v.bytes(),
  ct: v.bytes(),
});

export const passwordKdf = v.object({
  name: v.literal("PBKDF2-SHA256"),
  iterations: v.number(),
  salt: v.bytes(),
});

export function vaultsSchema() {
  return {
    // One per user. Both wrapped keys hold the same master key; neither can be
    // opened without the user's encryption password or recovery key.
    userVaults: defineTable({
      ownerId: v.id("users"),
      // Incremented on every write so stale devices can't overwrite newer keys.
      version: v.number(),
      kdf: passwordKdf,
      passwordWrappedKey: encryptedBlob,
      recoveryWrappedKey: encryptedBlob,
      updatedAt: v.number(),
    }).index("by_ownerId", ["ownerId"]),
  };
}
