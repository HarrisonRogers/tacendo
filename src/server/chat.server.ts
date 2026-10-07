import '@tanstack/react-start/server-only';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  RetryError,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type ModelMessage,
} from 'ai';
import { z } from 'zod';
import {
  ATTACHMENT_MEDIA_TYPES,
  IMAGE_MEDIA_TYPE,
  MAX_FILENAME_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_CHAT,
  MAX_TEXT_FILE_BYTES,
  dataUrlLength,
  type AttachmentMediaType,
} from '../lib/attachments';
import { verifyPrivySession } from './auth.server';
import { billingConfigured, reserveCredit, settleUsage, type UsageOutcome } from './billing.server';
import { readInferenceProvider } from './inference.server';
import { reasoningValues, type ReasoningValue } from '../lib/reasoning';
import {
  type BillingPricing,
  defaultModel,
  readBillingPricing,
  readModels,
} from './models.server';

const MAX_OUTPUT_TOKENS = 8192;
// Reasoning models can think for minutes before writing their answer.
const REPLY_TIMEOUT_MS = 120_000;
const REASONING_REPLY_TIMEOUT_MS = 300_000;

// Upper estimate of an image's input tokens at the size the browser scales
// images to (1568px on the longest side).
const IMAGE_INPUT_TOKENS = 4096;
// Every image in the conversation is sent with each request, plus text and
// text files.
const MAX_REQUEST_BYTES = MAX_IMAGES_PER_CHAT * dataUrlLength(IMAGE_MEDIA_TYPE, MAX_IMAGE_BYTES) + 4_000_000;

// Rough token count for a reply that ended without usage (~3 characters per
// token; errs toward charging slightly more than the provider did).
function estimateTokens(characters: number) {
  return Math.ceil(characters / 3);
}

// Accept text conversations, with images and text files attached by the user
// as the browser prepares them (src/lib/attachments.ts). Never accept a
// client-selected provider or system prompt.
const chatRequestSchema = z.object({
  model: z.string().trim().min(1).max(256).optional(),
  effort: z.enum(reasoningValues).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        parts: z
          .array(
            z.discriminatedUnion('type', [
              z.object({
                type: z.literal('text'),
                text: z.string().max(50_000),
              }),
              z.object({
                type: z.literal('reasoning'),
                text: z.string().max(100_000),
              }),
              z.object({ type: z.literal('step-start') }),
              z.object({
                type: z.literal('file'),
                mediaType: z.enum(ATTACHMENT_MEDIA_TYPES),
                filename: z.string().max(MAX_FILENAME_LENGTH).optional(),
                url: z.string().max(dataUrlLength(IMAGE_MEDIA_TYPE, MAX_IMAGE_BYTES)),
              }),
            ]),
          )
          .max(128),
      }),
    )
    .min(1)
    .max(100),
});

function errorResponse(message: string, status: number) {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

// Reads at most `limit` bytes of the body; null if it's longer.
async function readBody(request: Request, limit: number) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

// An attachment's contents, or null if it isn't a file the browser would have
// prepared: a JPEG image or UTF-8 text, within the size limits.
function readAttachment(part: {
  mediaType: AttachmentMediaType;
  url: string;
}): { image: Uint8Array } | { text: string } | null {
  const prefix = `data:${part.mediaType};base64,`;
  if (!part.url.startsWith(prefix)) return null;
  const base64 = part.url.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return null;
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'));
  if (part.mediaType === IMAGE_MEDIA_TYPE) {
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return isJpeg && bytes.length <= MAX_IMAGE_BYTES ? { image: bytes } : null;
  }
  if (bytes.length > MAX_TEXT_FILE_BYTES) return null;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return null;
  }
}

// A text file as the model sees it, labelled with its name.
function fileText(filename: string | undefined, text: string) {
  const name = (filename || 'Untitled').replace(/["<>\r\n]/g, '_');
  return `<file name="${name}">\n${text}\n</file>`;
}

function streamError(error: unknown) {
  // The SDK wraps retryable failures after the final attempt.
  if (RetryError.isInstance(error)) {
    error = error.lastError;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'The reply timed out. Please retry.';
  }
  if (APICallError.isInstance(error)) {
    // Inspect only the provider's error type; never expose its raw message,
    // response body, or request content to the client.
    const providerError = z
      .object({ error: z.object({ type: z.string() }) })
      .safeParse(error.data);
    if (
      providerError.success &&
      providerError.data.error.type === 'upstream_verification_failed'
    ) {
      return 'We couldn’t verify the selected model’s confidential server. Retry later or choose another model.';
    }
    if (error.statusCode === 401 || error.statusCode === 402 || error.statusCode === 403) {
      return 'Chat is temporarily unavailable. Please try again later.';
    }
    if (error.statusCode === 429) {
      return 'The model service is busy right now. Wait a moment and retry.';
    }
    if (error.statusCode != null && error.statusCode >= 500) {
      return 'The model service is currently unavailable. Retry later or choose another model.';
    }
  }
  return 'The reply could not be completed. Please retry.';
}

export async function handleChat(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse('Cross-origin chat requests are not allowed.', 403);
  }

  // Fail closed: inference is never called without a verified Privy session.
  const session = await verifyPrivySession(request);
  if (!session.ok) {
    return errorResponse(session.message, session.status);
  }

  const provider = readInferenceProvider();
  const { apiKey } = provider;
  if (!apiKey) {
    return errorResponse(
      'Chat is not configured yet. Please try again later.',
      503,
    );
  }
  if (!billingConfigured()) {
    return errorResponse(
      'Chat is not configured yet. Add BILLING_SERVER_SECRET to the server environment.',
      503,
    );
  }

  let body: unknown;
  try {
    const raw = await readBody(request, MAX_REQUEST_BYTES);
    if (raw === null) {
      return errorResponse(
        'This conversation is too long. Start a new chat.',
        413,
      );
    }
    body = JSON.parse(raw);
  } catch {
    return errorResponse('Invalid chat request.', 400);
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      'Send a message, or start a new chat if this conversation is too long.',
      400,
    );
  }

  // Reasoning and UI metadata are not replayed as conversation content. Text
  // files are read as text; images are passed to the model as images.
  const messages: ModelMessage[] = [];
  let inputCharacters = 0;
  let imageCount = 0;
  for (const message of parsed.data.messages) {
    const texts: string[] = [];
    const images: Uint8Array[] = [];
    for (const part of message.parts) {
      if (part.type === 'text') {
        texts.push(part.text);
      } else if (part.type === 'file') {
        const attachment = message.role === 'user' ? readAttachment(part) : null;
        if (!attachment) {
          return errorResponse('An attached file couldn’t be read. Start a new chat and attach it again.', 400);
        }
        if ('image' in attachment) images.push(attachment.image);
        else texts.push(fileText(part.filename, attachment.text));
      }
    }
    const text = texts.join('\n');
    if (!text.trim() && !images.length) continue;
    inputCharacters += text.length;
    imageCount += images.length;
    messages.push(
      message.role === 'assistant'
        ? { role: 'assistant', content: text }
        : images.length
          ? {
              role: 'user',
              content: [
                ...images.map((data) => ({ type: 'file' as const, data, mediaType: IMAGE_MEDIA_TYPE })),
                ...(text.trim() ? [{ type: 'text' as const, text }] : []),
              ],
            }
          : { role: 'user', content: text },
    );
  }
  if (!messages.length || messages.at(-1)?.role !== 'user') {
    return errorResponse('A user message is required.', 400);
  }
  if (imageCount > MAX_IMAGES_PER_CHAT) {
    return errorResponse(`A chat can include up to ${MAX_IMAGES_PER_CHAT} images. Start a new chat to send more.`, 400);
  }

  let modelId: string;
  let reasoningEffort: ReasoningValue | undefined;
  let reasons: boolean;
  let pricing: BillingPricing | null;
  try {
    const models = await readModels(provider);
    modelId = parsed.data.model ?? defaultModel(models, provider);
    const model = models.find(model => model.key === modelId);
    if (!model) {
      return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
    }
    if (imageCount && !model.acceptsImages) {
      return errorResponse('This model can’t read images. Choose a model marked Images, or start a new chat.', 400);
    }
    if (parsed.data.effort && !model.reasoning?.options.some(option => option.value === parsed.data.effort)) {
      return errorResponse('This reasoning setting is not supported by this model. Reload the page and choose another setting.', 400);
    }
    reasoningEffort = model.reasoning ? parsed.data.effort ?? model.reasoning.defaultValue : undefined;
    reasons = model.reasons;
    pricing = await readBillingPricing(modelId, provider);
  } catch {
    return errorResponse('Unable to load models. Please retry.', 503);
  }
  if (!pricing) {
    return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
  }

  // Hold the worst case before calling inference: at most about one token per
  // input character and the upper estimate per image, plus the output cap.
  const requestId = crypto.randomUUID();
  const imageTokens = imageCount * IMAGE_INPUT_TOKENS;
  try {
    const reservation = await reserveCredit(session.token, {
      requestId,
      modelId,
      pricing,
      estimatedInputTokens: inputCharacters + messages.length * 16 + imageTokens,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    if (reservation === 'insufficientCredit') {
      return errorResponse(
        'You don’t have enough credit for this reply. Top up, or choose a cheaper model.',
        402,
      );
    }
  } catch {
    return errorResponse('Unable to check your credit right now. Please retry.', 503);
  }

  // Settles exactly once, whichever way the stream ends.
  let outputCharacters = 0;
  let settled = false;
  const settle = (outcome: UsageOutcome) => {
    if (settled) return;
    settled = true;
    void settleUsage(requestId, outcome);
  };
  const settleEstimate = () =>
    settle({
      kind: 'estimate',
      inputTokens: estimateTokens(inputCharacters) + imageTokens,
      outputTokens: estimateTokens(outputCharacters),
    });

  const inference = createOpenAICompatible({
    name: provider.name,
    baseURL: provider.baseURL,
    apiKey,
    // Streams token usage in the final chunk, which billing depends on.
    includeUsage: true,
  });

  try {
    const result = streamText({
      model: inference.chatModel(modelId),
      messages,
      providerOptions: {
        [provider.name]: {
          ...(provider.name === 'phala' ? { provider: { aci_verified: true } } : {}),
          ...(reasoningEffort ? { reasoningEffort } : {}),
        },
      },
      abortSignal: request.signal,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxRetries: 1,
      timeout: {
        totalMs: reasons ? REASONING_REPLY_TIMEOUT_MS : REPLY_TIMEOUT_MS,
        firstChunkMs: 45_000,
        chunkMs: 30_000,
      },
      onChunk: ({ chunk }) => {
        if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
          outputCharacters += chunk.text.length;
        }
      },
      onFinish: ({ totalUsage }) => {
        const { inputTokens, outputTokens } = totalUsage;
        if (inputTokens === undefined || outputTokens === undefined) {
          settleEstimate();
          return;
        }
        settle({
          kind: 'usage',
          inputTokens,
          outputTokens,
          ...(totalUsage.inputTokenDetails.cacheReadTokens !== undefined
            ? { cachedInputTokens: totalUsage.inputTokenDetails.cacheReadTokens }
            : {}),
        });
      },
      // Account for what the provider generated before the user stopped.
      onAbort: settleEstimate,
      // Suppress SDK error logging; provider errors can contain request content.
      // Release the reservation on a failure before any output.
      onError: () => {
        if (outputCharacters > 0) settleEstimate();
        else settle({ kind: 'release' });
      },
    });

    return createUIMessageStreamResponse({
      headers: { 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
      stream: toUIMessageStream({
        stream: result.stream,
        sendReasoning: true,
        // The model that answered, which the browser saves (encrypted) with
        // the reply so the chat reopens on it.
        messageMetadata: ({ part }) => (part.type === 'start' ? { model: modelId } : undefined),
        onError: streamError,
      }),
    });
  } catch (error) {
    settle({ kind: 'release' });
    return errorResponse(streamError(error), 502);
  }
}
