import { defineTable } from "convex/server";
import { v } from "convex/values";

// AES-256-GCM output from the browser. The server never holds a key that can
// open it; see src/lib/vaultCrypto.ts.
export const encryptedBlob = v.object({
  v: v.literal(1),
  iv: v.bytes(),
  ct: v.bytes(),
});

// A passkey's copy of the master key, wrapped under its PRF output.
export const vaultPasskey = v.object({
  credentialId: v.bytes(),
  wrappedKey: encryptedBlob,
});

export function vaultsSchema() {
  return {
    // One per user. The recovery-wrapped key is written once at setup and
    // never changes, so history stays recoverable if every passkey is lost.
    userVaults: defineTable({
      ownerId: v.id("users"),
      recoveryWrappedKey: encryptedBlob,
    }).index("by_ownerId", ["ownerId"]),

    // Each holds the same master key as the vault; none can be opened without
    // the matching passkey.
    vaultPasskeys: defineTable({
      ownerId: v.id("users"),
      ...vaultPasskey.fields,
    }).index("by_ownerId", ["ownerId"]),
  };
}
