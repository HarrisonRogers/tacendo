import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decryptField, encryptField, fromHex, requestAad, responseAad } from '../src/lib/e2ee.ts'

// Fixed inputs from the gateway's E2EE v2 test vectors:
// https://github.com/Dstack-TEE/private-ai-gateway/blob/main/spec/e2ee-v2-test-vectors.md
const SERVICE_SEED = new Uint8Array(32).fill(0x03)
const SERVICE_PUBLIC_KEY = '5dfedd3b6bd47f6fa28ee15d969d5bb0ea53774d488bdaf9df1c6e0124b3ef22'
const context = {
  model: 'demo-model',
  nonce: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
  timestamp: 1750000000,
}

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')

function servicePrivateKey() {
  // Importing with both halves checks that the vector's public key belongs to
  // its seed.
  return crypto.subtle.importKey('jwk', {
    kty: 'OKP',
    crv: 'X25519',
    d: base64url(SERVICE_SEED),
    x: base64url(fromHex(SERVICE_PUBLIC_KEY)),
  }, { name: 'X25519' }, false, ['deriveBits'])
}

test('request AAD matches the spec vector', () => {
  assert.equal(
    new TextDecoder().decode(requestAad(context, 'messages.0.content')),
    '{"algo":"x25519-aes-256-gcm-hkdf-sha256","field":"messages.0.content","model":"demo-model","nonce":"000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f","purpose":"aci.e2ee.request.v2","ts":1750000000}',
  )
})

test('response AAD matches the spec vector', () => {
  assert.equal(
    new TextDecoder().decode(responseAad(context, 'chatcmpl-123', 'choices.0.message.content')),
    '{"algo":"x25519-aes-256-gcm-hkdf-sha256","field":"choices.0.message.content","id":"chatcmpl-123","model":"demo-model","nonce":"000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f","purpose":"aci.e2ee.response.v2","ts":1750000000}',
  )
})

test('a field encrypted to the service key decrypts with its private key', async () => {
  const aad = requestAad(context, 'messages.0.content.0.text')
  const ciphertext = await encryptField(SERVICE_PUBLIC_KEY, 'Hello, enclave ✓', aad)
  assert.match(ciphertext, /^[0-9a-f]+$/)
  assert.equal(await decryptField(await servicePrivateKey(), ciphertext, aad), 'Hello, enclave ✓')
})

test('a field moved to another path fails to decrypt', async () => {
  const ciphertext = await encryptField(SERVICE_PUBLIC_KEY, 'secret', requestAad(context, 'messages.0.content.0.text'))
  await assert.rejects(decryptField(await servicePrivateKey(), ciphertext, requestAad(context, 'messages.1.content.0.text')))
})

test('each encryption uses a fresh ephemeral key and nonce', async () => {
  const aad = requestAad(context, 'messages.0.content')
  const [a, b] = await Promise.all([encryptField(SERVICE_PUBLIC_KEY, 'same', aad), encryptField(SERVICE_PUBLIC_KEY, 'same', aad)])
  assert.notEqual(a.slice(0, 88), b.slice(0, 88))
})
