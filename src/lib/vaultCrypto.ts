// Client-side encryption for saved chat history. Keys and plaintext never
// leave the browser; Convex only stores the ciphertext produced here.
//
// Key hierarchy:
//   password (PBKDF2) ─┐
//                      ├─ wraps ─ master key ─ wraps ─ chat key ─ encrypts ─ titles, messages
//   recovery key (HKDF)┘
//
// Every AES-GCM operation uses a fresh 96-bit IV and binds its ciphertext to
// the account, record and purpose through additional authenticated data, so
// ciphertext copied between records or accounts fails to decrypt.

export type EncryptedBlob = { v: 1, iv: ArrayBuffer, ct: ArrayBuffer }

export type PasswordKdf = { name: 'PBKDF2-SHA256', iterations: number, salt: ArrayBuffer }

// OWASP's current PBKDF2-HMAC-SHA256 recommendation. Unlocking rejects stored
// settings outside these bounds, so a tampered vault can't weaken or stall it.
export const KDF_ITERATIONS = 600_000
const MAX_KDF_ITERATIONS = 10_000_000

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

function randomBytes(length: number) {
  return crypto.getRandomValues(new Uint8Array(length))
}

function context(parts: string[]) {
  return encoder.encode(JSON.stringify(['private-ai', ...parts]))
}

export const contexts = {
  passwordWrap: (userId: string) => context(['vault/password/v1', userId]),
  recoveryWrap: (userId: string) => context(['vault/recovery/v1', userId]),
  chatKey: (userId: string, chatId: string) => context(['chat-key/v1', userId, chatId]),
  chatTitle: (userId: string, chatId: string) => context(['chat-title/v1', userId, chatId]),
  message: (userId: string, chatId: string, messageId: string, seq: number) =>
    context(['message/v1', userId, chatId, messageId, String(seq)]),
}

export function newPasswordKdf(): PasswordKdf {
  return { name: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: randomBytes(16).buffer }
}

export async function derivePasswordKey(password: string, kdf: PasswordKdf) {
  if (
    kdf.name !== 'PBKDF2-SHA256' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < KDF_ITERATIONS ||
    kdf.iterations > MAX_KDF_ITERATIONS ||
    kdf.salt.byteLength < 16
  ) {
    throw new Error('Unsupported key settings.')
  }
  // Normalize so the same password typed on another device derives the same key.
  const base = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: kdf.salt, iterations: kdf.iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

// A recovery key is 256 random bits, so HKDF (not a slow KDF) is sufficient.
export async function deriveRecoveryKey(recoveryKey: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', recoveryKey, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: encoder.encode('private-ai/recovery/v1') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

export function generateRecoveryKey() {
  const bytes = randomBytes(32)
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return { bytes, text: hex.toUpperCase().match(/.{8}/g)!.join('-') }
}

export function parseRecoveryKey(text: string) {
  const hex = text.replace(/[\s-]/g, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(hex)) return null
  return Uint8Array.from(hex.match(/.{2}/g)!, pair => parseInt(pair, 16))
}

// Generated extractable only so it can be wrapped; callers keep the
// non-extractable copy returned by unwrapKey for day-to-day use.
export function generateKey(usages: KeyUsage[]) {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, usages)
}

export async function wrapKey(key: CryptoKey, wrappingKey: CryptoKey, additionalData: Uint8Array<ArrayBuffer>): Promise<EncryptedBlob> {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.wrapKey('raw', key, wrappingKey, { name: 'AES-GCM', iv, additionalData })
  return { v: 1, iv: iv.buffer, ct }
}

export function unwrapKey(
  blob: EncryptedBlob,
  wrappingKey: CryptoKey,
  additionalData: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
  extractable = false,
) {
  if (blob.v !== 1) throw new Error('Unsupported ciphertext version.')
  return crypto.subtle.unwrapKey(
    'raw',
    blob.ct,
    wrappingKey,
    { name: 'AES-GCM', iv: blob.iv, additionalData },
    { name: 'AES-GCM' },
    extractable,
    usages,
  )
}

export async function encryptText(key: CryptoKey, text: string, additionalData: Uint8Array<ArrayBuffer>): Promise<EncryptedBlob> {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encoder.encode(text))
  return { v: 1, iv: iv.buffer, ct }
}

// Throws on a wrong key, tampered ciphertext or mismatched context.
export async function decryptText(key: CryptoKey, blob: EncryptedBlob, additionalData: Uint8Array<ArrayBuffer>) {
  if (blob.v !== 1) throw new Error('Unsupported ciphertext version.')
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.iv, additionalData }, key, blob.ct)
  return decoder.decode(plaintext)
}
