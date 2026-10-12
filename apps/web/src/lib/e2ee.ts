// Field-level encryption between this browser and Phala's attested inference
// gateway, following the E2EE v2 protocol (X25519 suite) that the gateway
// publishes in its attestation report:
// https://github.com/Dstack-TEE/private-ai-gateway/blob/main/spec/e2ee-v2.md
//
// Each content field is encrypted to the gateway's attested X25519 key with a
// fresh ephemeral key and AES-GCM nonce. Replies are encrypted back to a key
// pair generated for the request, whose private key never leaves this
// browser. The associated data binds every ciphertext to its model, field
// path, request nonce and timestamp (and, for replies, the response ID), so
// ciphertext can't be moved between fields or requests.
//
// Kept free of other app imports so tests can load it directly.

export const E2EE_VERSION = '2'
export const E2EE_ALGO = 'x25519-aes-256-gcm-hkdf-sha256'
const HKDF_INFO = new TextEncoder().encode('aci.e2ee.v2.x25519')

const PUBLIC_KEY_BYTES = 32
const NONCE_BYTES = 12
const TAG_BYTES = 16
// Every field carries an ephemeral public key, a nonce and a tag.
export const FIELD_OVERHEAD_BYTES = PUBLIC_KEY_BYTES + NONCE_BYTES + TAG_BYTES

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

export function toHex(bytes: ArrayBuffer | Uint8Array) {
  return Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function fromHex(hex: string) {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) throw new Error('Invalid hex.')
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

export function randomHex(byteLength: number) {
  return toHex(crypto.getRandomValues(new Uint8Array(byteLength)))
}

// Replaces lone surrogates, which UTF-8 can't encode, so the text the gateway
// decrypts is exactly the text this browser serialized.
export function wellFormed(text: string) {
  return decoder.decode(encoder.encode(text))
}

// RFC 8785 canonical JSON for a flat object of strings and integers: keys in
// UTF-16 code unit order, values as JSON.stringify writes them.
function canonicalJson(record: Record<string, string | number>) {
  const keys = Object.keys(record).sort()
  return `{${keys.map(key => `${JSON.stringify(key)}:${JSON.stringify(record[key])}`).join(',')}}`
}

export type FieldContext = { model: string, nonce: string, timestamp: number }

export function requestAad({ model, nonce, timestamp }: FieldContext, field: string) {
  return encoder.encode(canonicalJson({
    purpose: 'aci.e2ee.request.v2',
    algo: E2EE_ALGO,
    model,
    field,
    nonce,
    ts: timestamp,
  }))
}

export function responseAad({ model, nonce, timestamp }: FieldContext, responseId: string, field: string) {
  return encoder.encode(canonicalJson({
    purpose: 'aci.e2ee.response.v2',
    algo: E2EE_ALGO,
    model,
    id: responseId,
    field,
    nonce,
    ts: timestamp,
  }))
}

async function fieldKey(sharedSecret: ArrayBuffer, usage: 'encrypt' | 'decrypt') {
  const base = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    // An absent HKDF salt is HashLen zero bytes (RFC 5869).
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: HKDF_INFO },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  )
}

function importPublicKey(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.byteLength !== PUBLIC_KEY_BYTES) throw new Error('Invalid X25519 public key.')
  return crypto.subtle.importKey('raw', bytes, { name: 'X25519' }, false, [])
}

// A key pair for one request. The gateway encrypts the reply to its public
// key; the private key can't be exported.
export async function createClientKey() {
  const pair = await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']) as CryptoKeyPair
  return {
    privateKey: pair.privateKey,
    publicKeyHex: toHex(await crypto.subtle.exportKey('raw', pair.publicKey)),
  }
}

// Encrypts one field to `recipientHex` (an X25519 public key), returning the
// lowercase hex of ephemeral public key || nonce || ciphertext || tag.
export async function encryptField(recipientHex: string, plaintext: string, aad: Uint8Array<ArrayBuffer>) {
  const recipient = await importPublicKey(fromHex(recipientHex))
  const ephemeral = await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']) as CryptoKeyPair
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: recipient }, ephemeral.privateKey, 256)
  const key = await fieldKey(shared, 'encrypt')
  const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, encoder.encode(plaintext))
  const ephemeralPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey))
  const out = new Uint8Array(PUBLIC_KEY_BYTES + NONCE_BYTES + ciphertext.byteLength)
  out.set(ephemeralPublic, 0)
  out.set(iv, PUBLIC_KEY_BYTES)
  out.set(new Uint8Array(ciphertext), PUBLIC_KEY_BYTES + NONCE_BYTES)
  return toHex(out)
}

// Decrypts one field encrypted to `privateKey`. Throws on malformed input, a
// wrong key or mismatched associated data, so plaintext or tampered content
// is never accepted in place of ciphertext.
export async function decryptField(privateKey: CryptoKey, ciphertextHex: string, aad: Uint8Array<ArrayBuffer>) {
  const blob = fromHex(ciphertextHex)
  if (blob.byteLength < FIELD_OVERHEAD_BYTES) throw new Error('Invalid ciphertext.')
  const ephemeral = await importPublicKey(blob.slice(0, PUBLIC_KEY_BYTES))
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: ephemeral }, privateKey, 256)
  const key = await fieldKey(shared, 'decrypt')
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: blob.slice(PUBLIC_KEY_BYTES, PUBLIC_KEY_BYTES + NONCE_BYTES), additionalData: aad },
    key,
    blob.slice(PUBLIC_KEY_BYTES + NONCE_BYTES),
  )
  return decoder.decode(plaintext)
}

// Approximate plaintext size of an encrypted field, for metering. Never
// negative.
export function plaintextBytes(ciphertextHex: string) {
  return Math.max(0, ciphertextHex.length / 2 - FIELD_OVERHEAD_BYTES)
}
