import { z } from 'zod'
import { IMAGE_MEDIA_TYPE, MAX_ATTACHMENTS_PER_MESSAGE, MAX_IMAGE_BYTES, MAX_IMAGES_PER_CHAT, MAX_TEXT_FILE_BYTES, dataUrlLength } from './attachments'
import { FIELD_OVERHEAD_BYTES } from './e2ee'
import { GUEST_MAX_OUTPUT_TOKENS } from './guest'
import { reasoningValues } from './reasoning'

// The encrypted chat request the browser sends to /api/chat, which forwards it
// unchanged to Phala's attested gateway. Every content field is ciphertext
// (src/lib/e2ee.ts), so the app's server can check the request's shape, model
// and size but can't read it.
//
// The server forwards the request only if it's exactly JSON.stringify of what
// this schema parses, so the browser knows the bytes the gateway received and
// can check them against the gateway's signed receipt. Build requests with
// keys in the order the schema lists them.

export const PHALA_GATEWAY_URL = 'https://inference.phala.com/v1'

export const MAX_OUTPUT_TOKENS = 8192
export const MAX_MESSAGES = 100

// A user message's text, including its attached text files, is one field.
const MAX_TEXT_BYTES = 200_000 + MAX_ATTACHMENTS_PER_MESSAGE * (MAX_TEXT_FILE_BYTES + 1_000)
// Replies are capped at MAX_OUTPUT_TOKENS, but saved replies may be longer.
const MAX_REPLY_BYTES = 400_000
// The system prompt (src/lib/systemPrompt.ts), with room to grow.
const MAX_SYSTEM_BYTES = 16_000

const ciphertext = (maxPlaintextBytes: number) => z
  .string()
  .min(2 * FIELD_OVERHEAD_BYTES)
  .max(2 * (maxPlaintextBytes + FIELD_OVERHEAD_BYTES))
  .regex(/^[0-9a-f]+$/)

const textPart = (maxPlaintextBytes: number) => z.strictObject({
  type: z.literal('text'),
  text: ciphertext(maxPlaintextBytes),
})

const imagePart = z.strictObject({
  type: z.literal('image_url'),
  image_url: z.strictObject({ url: ciphertext(dataUrlLength(IMAGE_MEDIA_TYPE, MAX_IMAGE_BYTES)) }),
})

export const encryptedChatRequest = z.strictObject({
  model: z.string().min(1).max(256),
  // The system prompt, then up to MAX_MESSAGES of conversation.
  messages: z.array(z.discriminatedUnion('role', [
    z.strictObject({
      role: z.literal('system'),
      content: ciphertext(MAX_SYSTEM_BYTES),
    }),
    // Images first, then the message's text, as one part each.
    z.strictObject({
      role: z.literal('user'),
      content: z.array(z.union([imagePart, textPart(MAX_TEXT_BYTES)])).min(1).max(MAX_ATTACHMENTS_PER_MESSAGE + 1),
    }),
    // A reply's text, as the whole content or (when the text itself is a JSON
    // array, which the gateway would restore as structured content) as one
    // text part.
    z.strictObject({
      role: z.literal('assistant'),
      content: z.union([ciphertext(MAX_REPLY_BYTES), z.tuple([textPart(MAX_REPLY_BYTES)])]),
    }),
  ])).min(1).max(MAX_MESSAGES + 1).refine(
    messages => messages.every((message, index) => message.role !== 'system' || index === 0),
    'Only the first message may be a system message.',
  ),
  // Free messages from visitors without a wallet get a smaller cap.
  max_tokens: z.union([z.literal(MAX_OUTPUT_TOKENS), z.literal(GUEST_MAX_OUTPUT_TOKENS)]),
  stream: z.literal(true),
  stream_options: z.strictObject({ include_usage: z.literal(true) }),
  reasoning_effort: z.enum(reasoningValues).optional(),
  // Only upstreams the gateway has verified inside its TEE may serve the reply.
  provider: z.strictObject({ aci_verified: z.literal(true) }),
})

export type EncryptedChatRequest = z.infer<typeof encryptedChatRequest>

// Largest request body: every image in the chat plus the text.
export const MAX_REQUEST_BYTES = MAX_IMAGES_PER_CHAT * 2 * dataUrlLength(IMAGE_MEDIA_TYPE, MAX_IMAGE_BYTES) + 8_000_000

// Request headers of the E2EE v2 protocol.
export const e2eeHeaders = {
  version: 'X-E2EE-Version',
  clientKey: 'X-Client-Pub-Key',
  modelKey: 'X-Model-Pub-Key',
  nonce: 'X-E2EE-Nonce',
  timestamp: 'X-E2EE-Timestamp',
} as const

export const RECEIPT_HEADER = 'x-receipt-id'
export const RECEIPT_ID = /^[A-Za-z0-9_-]{1,128}$/
// Proves to /api/receipts that this server relayed the reply, so whoever made
// the request, signed in or not, can fetch its receipt.
export const RECEIPT_TOKEN_HEADER = 'x-receipt-token'
export const RECEIPT_TOKEN = /^[0-9a-f]{64}$/
