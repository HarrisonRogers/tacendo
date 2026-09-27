import { ConvexError, type Infer } from "convex/values";
import type { encryptedBlob } from "../vaults/schemas/vaultsSchema";

type EncryptedBlob = Infer<typeof encryptedBlob>;

// A wrapped 256-bit key is 32 bytes of ciphertext plus a 16-byte GCM tag.
export const WRAPPED_KEY_BYTES = 48;

// Rejects malformed ciphertext before it's stored. Content can't be checked
// here; the browser authenticates it when decrypting.
export function assertBlob(blob: EncryptedBlob, maxBytes: number, minBytes = 16) {
  if (
    blob.iv.byteLength !== 12 ||
    blob.ct.byteLength < minBytes ||
    blob.ct.byteLength > maxBytes
  ) {
    throw new ConvexError("Invalid encrypted data.");
  }
}

export function assertWrappedKey(blob: EncryptedBlob) {
  assertBlob(blob, WRAPPED_KEY_BYTES, WRAPPED_KEY_BYTES);
}

export function sameBytes(a: ArrayBuffer, b: ArrayBuffer) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  return x.every((byte, i) => byte === y[i]);
}

export function sameBlob(a: EncryptedBlob, b: EncryptedBlob) {
  return a.v === b.v && sameBytes(a.iv, b.iv) && sameBytes(a.ct, b.ct);
}
