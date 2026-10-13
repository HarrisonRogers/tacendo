import { APICallError, type ChatTransport, type FinishReason, type UIMessage, type UIMessageChunk } from 'ai'
import { z } from 'zod'
import { captureError } from './analytics'
import { IMAGE_MEDIA_TYPE, dataUrlBytes, isAttachmentPart } from './attachments'
import {
  MAX_OUTPUT_TOKENS,
  RECEIPT_HEADER,
  RECEIPT_ID,
  RECEIPT_TOKEN,
  RECEIPT_TOKEN_HEADER,
  e2eeHeaders,
  type EncryptedChatRequest,
} from './confidentialChat'
import { attestedGateway, verifyReceipt } from './confidentialGateway'
import {
  E2EE_VERSION,
  createClientKey,
  decryptField,
  encryptField,
  randomHex,
  requestAad,
  responseAad,
  wellFormed,
  type FieldContext,
} from './e2ee'
import { reasoningValues, type ReasoningValue } from './reasoning'
import { systemPrompt } from './systemPrompt'

// Sends chats to the model encrypted end to end between this browser and
// Phala's attested gateway (src/lib/e2ee.ts). The app's server relays the
// encrypted request and reply (src/server/chat.server.ts) and only sees their
// shape, model, size and token usage. After each reply, the gateway's signed
// receipt is checked against what this browser sent and received.

// Per-request options passed to sendMessage and regenerate.
const requestOptions = z.object({
  model: z.string().trim().min(1).max(256),
  effort: z.enum(reasoningValues).optional(),
})

export type ConfidentialMessageMetadata = {
  model?: string
  // Whether the gateway's receipt for this reply checked out. Not saved.
  receipt?: 'verified' | 'unverified'
}

// Whether a reply's receipt was checked in this session. Saved messages don't
// carry it.
export function receiptStatus(message: UIMessage) {
  return (message.metadata as ConfidentialMessageMetadata | undefined)?.receipt
}

type TransportOptions = {
  getAccessToken: () => Promise<string | null>
  // Runs before anything is sent; throwing stops the request.
  beforeSend?: (messages: UIMessage[]) => Promise<void>
  // Reply length cap; free messages from visitors without a wallet get less.
  maxOutputTokens?: EncryptedChatRequest['max_tokens']
  // Told the status /api/chat answered with, once per request.
  onResponse?: (status: number) => void
}

const fileDecoder = new TextDecoder('utf-8', { fatal: true })

// A text file as the model sees it, labelled with its name.
function fileText(filename: string | undefined, text: string) {
  const name = (filename || 'Untitled').replace(/["<>\r\n]/g, '_')
  return `<file name="${name}">\n${text}\n</file>`
}

// The gateway restores a whole-content field whose plaintext is a JSON array
// as structured content, so such a reply is sent as a text part instead.
function isJsonArray(text: string) {
  try {
    return Array.isArray(JSON.parse(text))
  } catch {
    return false
  }
}

// The request with readable content, in the shape and key order of
// encryptedChatRequest, led by the system prompt. Reasoning isn't sent back;
// text files are read as text and images are passed as images.
function buildRequest(messages: UIMessage[], model: string, effort: ReasoningValue | undefined, maxTokens: EncryptedChatRequest['max_tokens']): EncryptedChatRequest {
  const outgoing: EncryptedChatRequest['messages'] = []
  for (const message of messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue
    const texts: string[] = []
    const images: string[] = []
    for (const part of message.parts) {
      if (part.type === 'text') {
        texts.push(part.text)
      } else if (message.role === 'user' && isAttachmentPart(part)) {
        if (part.mediaType === IMAGE_MEDIA_TYPE) images.push(part.url)
        else texts.push(fileText(part.filename, fileDecoder.decode(dataUrlBytes(part.url))))
      }
    }
    const text = wellFormed(texts.join('\n'))
    if (!text.trim() && !images.length) continue
    if (message.role === 'assistant') {
      outgoing.push({ role: 'assistant', content: isJsonArray(text) ? [{ type: 'text', text }] : text })
    } else {
      outgoing.push({
        role: 'user',
        content: [
          ...images.map(url => ({ type: 'image_url' as const, image_url: { url } })),
          ...(text.trim() ? [{ type: 'text' as const, text }] : []),
        ],
      })
    }
  }
  if (outgoing.at(-1)?.role !== 'user') throw new Error('A user message is required.')
  return {
    model,
    messages: [{ role: 'system', content: systemPrompt(model) }, ...outgoing],
    max_tokens: maxTokens,
    stream: true,
    stream_options: { include_usage: true },
    ...(effort ? { reasoning_effort: effort } : {}),
    provider: { aci_verified: true },
  }
}

// Encrypts every content field in place, keeping the request's shape.
async function encryptRequest(request: EncryptedChatRequest, gatewayKey: string, context: FieldContext): Promise<EncryptedChatRequest> {
  const seal = (text: string, field: string) => encryptField(gatewayKey, text, requestAad(context, field))
  const messages = await Promise.all(request.messages.map(async (message, m): Promise<EncryptedChatRequest['messages'][number]> => {
    if (message.role === 'system') {
      return { role: 'system', content: await seal(message.content, `messages.${m}.content`) }
    }
    if (message.role === 'assistant') {
      return {
        role: 'assistant',
        content: typeof message.content === 'string'
          ? await seal(message.content, `messages.${m}.content`)
          : [{ type: 'text', text: await seal(message.content[0].text, `messages.${m}.content.0.text`) }],
      }
    }
    return {
      role: 'user',
      content: await Promise.all(message.content.map(async (part, c) => part.type === 'text'
        ? { type: 'text' as const, text: await seal(part.text, `messages.${m}.content.${c}.text`) }
        : { type: 'image_url' as const, image_url: { url: await seal(part.image_url.url, `messages.${m}.content.${c}.image_url.url`) } })),
    }
  }))
  return { ...request, messages }
}

// One SSE chunk from the gateway. Content fields must be strings (ciphertext);
// anything else fails the reply.
const streamChunk = z.object({
  id: z.string().optional(),
  choices: z.array(z.object({
    index: z.number().int().nonnegative().optional(),
    delta: z.object({
      content: z.string().nullish(),
      reasoning: z.string().nullish(),
      reasoning_content: z.string().nullish(),
    }).optional(),
    finish_reason: z.string().nullish(),
  })).optional(),
  error: z.object({ type: z.string().optional() }).optional(),
})

const FINISH_REASONS: Record<string, FinishReason> = {
  stop: 'stop',
  length: 'length',
  content_filter: 'content-filter',
  tool_calls: 'tool-calls',
}

function streamErrorText(type: string | undefined) {
  if (type === 'upstream_verification_failed') {
    return 'We couldn’t verify the selected model’s confidential server. Retry later or choose another model.'
  }
  if (type?.startsWith('e2ee_')) return 'The encrypted connection to the model failed. Please retry.'
  return 'The reply could not be completed. Please retry.'
}

class ReplyDecryptionError extends Error {
  constructor(options?: ErrorOptions) {
    super('This reply couldn’t be decrypted, so it was stopped. Please retry.', options)
    this.name = 'ReplyDecryptionError'
  }
}

// The `data:` payloads of an SSE stream, recording every byte read.
async function* sseData(reader: ReadableStreamDefaultReader<Uint8Array>, record: (bytes: Uint8Array) => void) {
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    record(value)
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '')
      buffer = buffer.slice(newline + 1)
      if (line.startsWith('data:')) yield line.slice(5).trimStart()
    }
  }
  const tail = (buffer + decoder.decode()).replace(/\r$/, '')
  if (tail.startsWith('data:')) yield tail.slice(5).trimStart()
}

function concat(chunks: Uint8Array[]) {
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

type ReplyContext = FieldContext & {
  privateKey: CryptoKey
  receiptId: string | null
  receiptToken: string | null
  restoredRequest: string
  getAccessToken: () => Promise<string | null>
}

// Decrypts the gateway's stream into UI message chunks. Fails closed: a field
// that isn't valid ciphertext for this request ends the reply with an error.
function replyStream(body: ReadableStream<Uint8Array>, context: ReplyContext): ReadableStream<UIMessageChunk> {
  const reader = body.getReader()
  const received: Uint8Array[] = []
  return new ReadableStream<UIMessageChunk>({
    async start(controller) {
      const metadata: ConfidentialMessageMetadata = { model: context.model }
      controller.enqueue({ type: 'start', messageMetadata: metadata })
      controller.enqueue({ type: 'start-step' })
      let open: 'reasoning' | 'text' | null = null
      let partCount = 0
      let partId = ''
      let finishReason: FinishReason | undefined
      const endPart = () => {
        if (open === 'reasoning') controller.enqueue({ type: 'reasoning-end', id: partId })
        if (open === 'text') controller.enqueue({ type: 'text-end', id: partId })
        open = null
      }
      const emit = (kind: 'reasoning' | 'text', delta: string) => {
        if (open !== kind) {
          endPart()
          open = kind
          partId = `${kind}-${partCount++}`
          controller.enqueue(kind === 'text' ? { type: 'text-start', id: partId } : { type: 'reasoning-start', id: partId })
        }
        controller.enqueue(kind === 'text' ? { type: 'text-delta', id: partId, delta } : { type: 'reasoning-delta', id: partId, delta })
      }
      try {
        for await (const data of sseData(reader, bytes => received.push(bytes))) {
          if (data === '[DONE]') continue
          let parsed: z.infer<typeof streamChunk>
          try {
            parsed = streamChunk.parse(JSON.parse(data))
          } catch (error) {
            throw new ReplyDecryptionError({ cause: error })
          }
          if (parsed.error) {
            controller.enqueue({ type: 'error', errorText: streamErrorText(parsed.error.type) })
            controller.close()
            return
          }
          const responseId = parsed.id ?? ''
          for (const [position, choice] of (parsed.choices ?? []).entries()) {
            const index = choice.index ?? position
            const decrypt = async (key: 'content' | 'reasoning' | 'reasoning_content') => {
              const value = choice.delta?.[key]
              if (!value) return ''
              try {
                return await decryptField(context.privateKey, value, responseAad(context, responseId, `choices.${index}.delta.${key}`))
              } catch (error) {
                throw new ReplyDecryptionError({ cause: error })
              }
            }
            // Providers send reasoning under either name.
            const reasoning = await decrypt('reasoning_content') || await decrypt('reasoning')
            if (reasoning) emit('reasoning', reasoning)
            const text = await decrypt('content')
            if (text) emit('text', text)
            if (choice.finish_reason) finishReason = FINISH_REASONS[choice.finish_reason] ?? 'other'
          }
        }
        endPart()
        controller.enqueue({ type: 'finish-step' })

        // Checked before the reply finishes, so it's recorded with the message.
        const failed = context.receiptId === null ? ['no-receipt-id'] : await verifyReceipt({
          receiptId: context.receiptId,
          receiptToken: context.receiptToken,
          restoredRequest: context.restoredRequest,
          response: concat(received),
        }, context.getAccessToken).catch(() => ['verifier-error'])
        const verified = failed.length === 0
        if (!verified) captureError(new Error(`Reply receipt could not be verified: ${failed.join(', ')}`), 'chat_receipt')
        controller.enqueue({ type: 'message-metadata', messageMetadata: { ...metadata, receipt: verified ? 'verified' : 'unverified' } })
        controller.enqueue({ type: 'finish', finishReason })
        controller.close()
      } catch (error) {
        void reader.cancel().catch(() => {})
        if (error instanceof ReplyDecryptionError) {
          captureError(error, 'chat_decrypt')
          try {
            controller.enqueue({ type: 'error', errorText: error.message })
            controller.close()
          } catch {
            // Already cancelled.
          }
          return
        }
        try {
          controller.error(error)
        } catch {
          // Already cancelled.
        }
      }
    },
    cancel() {
      void reader.cancel().catch(() => {})
    },
  })
}

export function createConfidentialChatTransport(options: TransportOptions): ChatTransport<UIMessage> {
  const sendMessages: ChatTransport<UIMessage>['sendMessages'] = async ({ messages, abortSignal, body }) => {
    await options.beforeSend?.(messages)
    const { model, effort } = requestOptions.parse(body)
    const request = buildRequest(messages, model, effort, options.maxOutputTokens ?? MAX_OUTPUT_TOKENS)

    const send = async (refresh: boolean) => {
      const gateway = await attestedGateway({ refresh })
      const context: FieldContext = {
        model,
        nonce: randomHex(32),
        timestamp: Math.floor((Date.now() + gateway.clockOffsetMs) / 1000),
      }
      const clientKey = await createClientKey()
      const encrypted = await encryptRequest(request, gateway.e2eeKey, context)
      const token = await options.getAccessToken()
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
          [e2eeHeaders.version]: E2EE_VERSION,
          [e2eeHeaders.clientKey]: clientKey.publicKeyHex,
          [e2eeHeaders.modelKey]: gateway.e2eeKey,
          [e2eeHeaders.nonce]: context.nonce,
          [e2eeHeaders.timestamp]: String(context.timestamp),
        },
        body: JSON.stringify(encrypted),
        signal: abortSignal,
      })
      return { response, context, clientKey }
    }

    let { response, context, clientKey } = await send(false)
    // 409: the gateway rotated its keys since this browser attested it.
    if (response.status === 409) ({ response, context, clientKey } = await send(true))
    options.onResponse?.(response.status)
    if (!response.ok || !response.body) {
      // The server's message is written for the user. Request content is
      // never attached to the error.
      throw new APICallError({
        message: (await response.text().catch(() => '')) || 'Unable to connect. Please retry.',
        url: '/api/chat',
        requestBodyValues: undefined,
        statusCode: response.status,
        isRetryable: false,
      })
    }
    const receiptId = response.headers.get(RECEIPT_HEADER)
    const receiptToken = response.headers.get(RECEIPT_TOKEN_HEADER)
    return replyStream(response.body, {
      ...context,
      privateKey: clientKey.privateKey,
      receiptId: receiptId && RECEIPT_ID.test(receiptId) ? receiptId : null,
      receiptToken: receiptToken && RECEIPT_TOKEN.test(receiptToken) ? receiptToken : null,
      restoredRequest: JSON.stringify(request),
      getAccessToken: options.getAccessToken,
    })
  }

  return { sendMessages, reconnectToStream: async () => null }
}
