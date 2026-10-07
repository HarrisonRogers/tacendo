// Client-side encryption for saved chat history. Keys and plaintext never
// leave the browser; Convex only stores the ciphertext produced here.
//
// Key hierarchy:
//   passkey PRF output (HKDF) ─┐
//                              ├─ wraps ─ master key ─ wraps ─ chat key ─ encrypts ─ titles, messages, attachments
//   recovery key (HKDF) ───────┘
//
// Each registered passkey wraps its own copy of the master key; see
// src/lib/vaultPasskey.ts for how its PRF output is obtained.
//
// Every AES-GCM operation uses a fresh 96-bit IV and binds its ciphertext to
// the account, record and purpose through additional authenticated data, so
// ciphertext copied between records or accounts fails to decrypt.

export type EncryptedBlob = { v: 1; iv: ArrayBuffer; ct: ArrayBuffer };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function randomBytes(length: number) {
  return crypto.getRandomValues(new Uint8Array(length));
}

function context(parts: string[]) {
  return encoder.encode(JSON.stringify(['private-ai', ...parts]));
}

export const contexts = {
  passkeyWrap: (userId: string) => context(['vault/passkey/v1', userId]),
  recoveryWrap: (userId: string) => context(['vault/recovery/v1', userId]),
  chatKey: (userId: string, chatId: string) =>
    context(['chat-key/v1', userId, chatId]),
  chatTitle: (userId: string, chatId: string) =>
    context(['chat-title/v1', userId, chatId]),
  message: (userId: string, chatId: string, messageId: string, seq: number) =>
    context(['message/v1', userId, chatId, messageId, String(seq)]),
  // A file attached to a message, by its position among the message's files.
  attachment: (userId: string, chatId: string, messageId: string, index: number) =>
    context(['attachment/v1', userId, chatId, messageId, String(index)]),
};

// Both inputs are 256 uniformly random bits, so HKDF (not a slow KDF) is
// sufficient.
async function deriveWrappingKey(secret: Uint8Array<ArrayBuffer>, info: string) {
  if (secret.byteLength !== 32) throw new Error('Unsupported key material.');
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: encoder.encode(info),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

export function derivePasskeyKey(prfOutput: Uint8Array<ArrayBuffer>) {
  return deriveWrappingKey(prfOutput, 'private-ai/passkey/v1');
}

export function deriveRecoveryKey(recoveryKey: Uint8Array<ArrayBuffer>) {
  return deriveWrappingKey(recoveryKey, 'private-ai/recovery/v1');
}

export function generateRecoveryKey() {
  const bytes = randomBytes(32);
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return { bytes, text: hex.toUpperCase().match(/.{8}/g)!.join('-') };
}

export function parseRecoveryKey(text: string) {
  const hex = text.replace(/[\s-]/g, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  return Uint8Array.from(hex.match(/.{2}/g)!, (pair) => parseInt(pair, 16));
}

// Creates the master key (usages wrapKey/unwrapKey) and each chat key
// (encrypt/decrypt). Web Crypto fills the 256-bit key from the operating
// system's cryptographically secure random generator; no passkey or wallet
// data goes into it, so it can't be guessed or re-derived.
// Generated extractable only so it can be wrapped; callers keep the
// non-extractable copy returned by unwrapKey for day-to-day use.
export function generateKey(usages: KeyUsage[]) {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    usages,
  );
}

export async function wrapKey(
  key: CryptoKey,
  wrappingKey: CryptoKey,
  additionalData: Uint8Array<ArrayBuffer>,
): Promise<EncryptedBlob> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.wrapKey('raw', key, wrappingKey, {
    name: 'AES-GCM',
    iv,
    additionalData,
  });
  return { v: 1, iv: iv.buffer, ct };
}

export function unwrapKey(
  blob: EncryptedBlob,
  wrappingKey: CryptoKey,
  additionalData: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
  extractable = false,
) {
  if (blob.v !== 1) throw new Error('Unsupported ciphertext version.');
  return crypto.subtle.unwrapKey(
    'raw',
    blob.ct,
    wrappingKey,
    { name: 'AES-GCM', iv: blob.iv, additionalData },
    { name: 'AES-GCM' },
    extractable,
    usages,
  );
}

export async function encryptBytes(
  key: CryptoKey,
  bytes: Uint8Array<ArrayBuffer>,
  additionalData: Uint8Array<ArrayBuffer>,
): Promise<EncryptedBlob> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    key,
    bytes,
  );
  return { v: 1, iv: iv.buffer, ct };
}

export function encryptText(
  key: CryptoKey,
  text: string,
  additionalData: Uint8Array<ArrayBuffer>,
) {
  return encryptBytes(key, encoder.encode(text), additionalData);
}

// Throws on a wrong key, tampered ciphertext or mismatched context.
export async function decryptBytes(
  key: CryptoKey,
  blob: EncryptedBlob,
  additionalData: Uint8Array<ArrayBuffer>,
) {
  if (blob.v !== 1) throw new Error('Unsupported ciphertext version.');
  return await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: blob.iv, additionalData },
    key,
    blob.ct,
  );
}

export async function decryptText(
  key: CryptoKey,
  blob: EncryptedBlob,
  additionalData: Uint8Array<ArrayBuffer>,
) {
  return decoder.decode(await decryptBytes(key, blob, additionalData));
}
