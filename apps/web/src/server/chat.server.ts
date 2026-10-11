import '@tanstack/react-start/server-only';
import { z } from 'zod';
import { MAX_IMAGES_PER_CHAT } from '../lib/attachments';
import {
  MAX_OUTPUT_TOKENS,
  MAX_REQUEST_BYTES,
  PHALA_GATEWAY_URL,
  RECEIPT_HEADER,
  RECEIPT_ID,
  e2eeHeaders,
  encryptedChatRequest,
  type EncryptedChatRequest,
} from '../lib/confidentialChat';
import { E2EE_VERSION, plaintextBytes } from '../lib/e2ee';
import { verifySession } from './auth.server';
import { billingConfigured, reserveCredit, settleUsage, type UsageOutcome } from './billing.server';
import { readInferenceProvider } from './inference.server';
import { readBillingPricing, readModels } from './models.server';

// Relays end-to-end encrypted chat requests between the browser and Phala's
// attested gateway (src/lib/confidentialTransport.ts). Every prompt, file and
// reply passing through here is ciphertext only the gateway's TEE and the
// user's browser can read: this server checks the caller, model, size and
// credit, adds the API key, forwards the request byte for byte, and meters the
// reply from the token usage the gateway reports in the clear. It never sees
// readable content, and refuses requests that carry any.

// Reasoning models can think for minutes before writing their answer.
const REPLY_TIMEOUT_MS = 120_000;
const REASONING_REPLY_TIMEOUT_MS = 300_000;

// Upper estimate of an image's input tokens at the size the browser scales
// images to (1568px on the longest side).
const IMAGE_INPUT_TOKENS = 4096;

// Rough token count for a reply that ended without usage (~3 bytes per token;
// errs toward charging slightly more than the provider did).
function estimateTokens(bytes: number) {
  return Math.ceil(bytes / 3);
}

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

// The E2EE v2 headers, checked for shape. The gateway checks that the model
// key is one it attested and rejects stale timestamps and replayed nonces.
const e2eeRequestHeaders = z.object({
  version: z.literal(E2EE_VERSION),
  clientKey: z.string().regex(/^[0-9a-f]{64}$/),
  modelKey: z.string().regex(/^[0-9a-f]{64}$/),
  nonce: z.string().regex(/^[0-9a-f]{64}$/),
  timestamp: z.string().regex(/^\d{1,12}$/),
});

// Approximate plaintext size of the conversation's text, for the credit hold.
function inputBytes(request: EncryptedChatRequest) {
  let total = 0;
  for (const message of request.messages) {
    if (typeof message.content === 'string') {
      total += plaintextBytes(message.content);
      continue;
    }
    for (const part of message.content) {
      if (part.type === 'text') total += plaintextBytes(part.text);
    }
  }
  return total;
}

function imageCount(request: EncryptedChatRequest) {
  return request.messages.reduce((count, message) => count + (
    message.role === 'user' ? message.content.filter(part => part.type === 'image_url').length : 0
  ), 0);
}

// Maps a gateway error to a message for the user. Only the provider's error
// type is inspected; its raw message and body are never exposed or logged.
function upstreamErrorResponse(status: number, body: string) {
  let type: string | undefined;
  try {
    type = z.object({ error: z.object({ type: z.string() }) }).parse(JSON.parse(body)).error.type;
  } catch {
    // Not a typed error.
  }
  if (type === 'upstream_verification_failed') {
    return errorResponse('We couldn’t verify the selected model’s confidential server. Retry later or choose another model.', 502);
  }
  if (type === 'e2ee_invalid_timestamp') {
    return errorResponse('Your device’s clock is too far off to send an encrypted message. Check its date and time, then retry.', 400);
  }
  // The browser re-attests the gateway and retries once.
  if (type === 'e2ee_model_key_mismatch') {
    return errorResponse('The model’s encryption key has changed. Please retry.', 409);
  }
  if (type?.startsWith('e2ee_')) {
    return errorResponse('The encrypted connection to the model failed. Reload the page and retry.', 502);
  }
  if (status === 401 || status === 402 || status === 403) {
    return errorResponse('Chat is temporarily unavailable. Please try again later.', 503);
  }
  if (status === 429) {
    return errorResponse('The model service is busy right now. Wait a moment and retry.', 429);
  }
  if (status >= 500) {
    return errorResponse('The model service is currently unavailable. Retry later or choose another model.', 502);
  }
  return errorResponse('The reply could not be completed. Please retry.', 502);
}

// Reads token usage, and the size of the encrypted output so far, from the
// reply's SSE stream without changing it. Content fields are ciphertext; only
// their lengths are used.
const meteredChunk = z.object({
  choices: z.array(z.object({
    delta: z.object({
      content: z.string().nullish(),
      reasoning: z.string().nullish(),
      reasoning_content: z.string().nullish(),
    }).nullish(),
  })).nullish(),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
    prompt_tokens_details: z.object({ cached_tokens: z.number().int().nonnegative().nullish() }).nullish(),
  }).nullish(),
});

function usageMeter() {
  const decoder = new TextDecoder();
  let buffer = '';
  let outputBytes = 0;
  let usage: z.infer<typeof meteredChunk>['usage'] = null;
  const readLine = (line: string) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let chunk: z.infer<typeof meteredChunk>;
    try {
      chunk = meteredChunk.parse(JSON.parse(data));
    } catch {
      return;
    }
    for (const choice of chunk.choices ?? []) {
      const delta = choice.delta;
      if (!delta) continue;
      outputBytes += plaintextBytes(delta.content ?? '') + Math.max(
        plaintextBytes(delta.reasoning_content ?? ''),
        plaintextBytes(delta.reasoning ?? ''),
      );
    }
    if (chunk.usage) usage = chunk.usage;
  };
  return {
    push(bytes: Uint8Array) {
      buffer += decoder.decode(bytes, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        readLine(buffer.slice(0, newline).replace(/\r$/, ''));
        buffer = buffer.slice(newline + 1);
      }
    },
    end() {
      readLine((buffer + decoder.decode()).replace(/\r$/, ''));
      buffer = '';
    },
    usage: () => usage,
    outputBytes: () => outputBytes,
  };
}

export async function handleChat(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse('Cross-origin chat requests are not allowed.', 403);
  }

  // Fail closed: inference is never called without a verified session.
  const session = await verifySession(request);
  if (!session.ok) {
    return errorResponse(session.message, session.status);
  }

  // Only Phala's gateway is attested and encrypted to from the browser, so
  // chat stays off rather than sending readable content to another provider.
  const provider = readInferenceProvider();
  const { apiKey } = provider;
  if (provider.name !== 'phala' || !apiKey) {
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

  const headers = e2eeRequestHeaders.safeParse({
    version: request.headers.get(e2eeHeaders.version),
    clientKey: request.headers.get(e2eeHeaders.clientKey),
    modelKey: request.headers.get(e2eeHeaders.modelKey),
    nonce: request.headers.get(e2eeHeaders.nonce),
    timestamp: request.headers.get(e2eeHeaders.timestamp),
  });
  if (!headers.success) {
    return errorResponse('This page is out of date. Reload it to send encrypted messages.', 400);
  }

  let raw: string | null;
  let body: unknown;
  try {
    raw = await readBody(request, MAX_REQUEST_BYTES);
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

  // Every content field must be ciphertext. The request is forwarded only in
  // the exact form the schema parses, so nothing unchecked reaches the gateway
  // and the browser can match it against the gateway's receipt.
  const parsed = encryptedChatRequest.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      'Send a message, or start a new chat if this conversation is too long.',
      400,
    );
  }
  const forwarded = JSON.stringify(parsed.data);
  if (forwarded !== raw) {
    return errorResponse('Invalid chat request.', 400);
  }
  const chat = parsed.data;
  if (chat.messages.at(-1)?.role !== 'user') {
    return errorResponse('A user message is required.', 400);
  }
  const images = imageCount(chat);
  if (images > MAX_IMAGES_PER_CHAT) {
    return errorResponse(`A chat can include up to ${MAX_IMAGES_PER_CHAT} images. Start a new chat to send more.`, 400);
  }

  const modelId = chat.model;
  let reasons: boolean;
  let pricing: Awaited<ReturnType<typeof readBillingPricing>>;
  try {
    const models = await readModels(provider);
    const model = models.find(model => model.key === modelId);
    if (!model) {
      return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
    }
    if (images && !model.acceptsImages) {
      return errorResponse('This model can’t read images. Choose a model marked Images, or start a new chat.', 400);
    }
    if (chat.reasoning_effort && !model.reasoning?.options.some(option => option.value === chat.reasoning_effort)) {
      return errorResponse('This reasoning setting is not supported by this model. Reload the page and choose another setting.', 400);
    }
    reasons = model.reasons;
    pricing = await readBillingPricing(modelId, provider);
  } catch {
    return errorResponse('Unable to load models. Please retry.', 503);
  }
  if (!pricing) {
    return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
  }

  // Hold the worst case before calling inference: at most about one token per
  // input byte and the upper estimate per image, plus the output cap.
  const requestId = crypto.randomUUID();
  const textBytes = inputBytes(chat);
  const imageTokens = images * IMAGE_INPUT_TOKENS;
  try {
    const reservation = await reserveCredit(session.token, {
      requestId,
      modelId,
      pricing,
      estimatedInputTokens: textBytes + chat.messages.length * 16 + imageTokens,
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
  let settled = false;
  const settle = (outcome: UsageOutcome) => {
    if (settled) return;
    settled = true;
    void settleUsage(requestId, outcome);
  };
  const meter = usageMeter();
  // Usage the gateway reported, else an estimate; a failure before any output
  // releases the hold.
  const settleFromMeter = (ended: 'done' | 'aborted' | 'failed') => {
    const usage = meter.usage();
    if (usage) {
      const cached = usage.prompt_tokens_details?.cached_tokens;
      settle({
        kind: 'usage',
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
        ...(cached != null ? { cachedInputTokens: cached } : {}),
      });
    } else if (ended === 'failed' && meter.outputBytes() === 0) {
      settle({ kind: 'release' });
    } else {
      settle({
        kind: 'estimate',
        inputTokens: estimateTokens(textBytes) + imageTokens,
        outputTokens: estimateTokens(meter.outputBytes()),
      });
    }
  };

  const timeout = AbortSignal.timeout(reasons ? REASONING_REPLY_TIMEOUT_MS : REPLY_TIMEOUT_MS);
  const signal = AbortSignal.any([request.signal, timeout]);
  let upstream: Response;
  try {
    upstream = await fetch(`${PHALA_GATEWAY_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        [e2eeHeaders.version]: headers.data.version,
        [e2eeHeaders.clientKey]: headers.data.clientKey,
        [e2eeHeaders.modelKey]: headers.data.modelKey,
        [e2eeHeaders.nonce]: headers.data.nonce,
        [e2eeHeaders.timestamp]: headers.data.timestamp,
      },
      body: forwarded,
      signal,
    });
  } catch {
    settle({ kind: 'release' });
    return timeout.aborted
      ? errorResponse('The reply timed out. Please retry.', 504)
      : errorResponse('The model service is currently unavailable. Retry later or choose another model.', 502);
  }
  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => '');
    settle({ kind: 'release' });
    return upstreamErrorResponse(upstream.status, text);
  }

  // Passed through unchanged: the browser hashes these exact bytes to check
  // them against the gateway's receipt.
  const reader = upstream.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          meter.end();
          settleFromMeter('done');
          controller.close();
          return;
        }
        meter.push(value);
        controller.enqueue(value);
      } catch (error) {
        settleFromMeter(request.signal.aborted ? 'aborted' : 'failed');
        controller.error(error);
      }
    },
    // The user stopped the reply or left. Account for what the provider
    // generated before then.
    cancel() {
      settleFromMeter('aborted');
      void reader.cancel().catch(() => {});
    },
  });

  const receiptId = upstream.headers.get(RECEIPT_HEADER);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      ...(receiptId && RECEIPT_ID.test(receiptId) ? { [RECEIPT_HEADER]: receiptId } : {}),
    },
  });
}

// Fetches the gateway's signed receipt for a reply, which only the API key
// that made the request can read. Receipts hold hashes and routing facts, never
// content; the browser verifies the signature itself, so this can only
// withhold a receipt, not alter one.
export async function handleReceipt(request: Request, receiptId: string) {
  const session = await verifySession(request);
  if (!session.ok) {
    return errorResponse(session.message, session.status);
  }
  const provider = readInferenceProvider();
  if (provider.name !== 'phala' || !provider.apiKey) {
    return errorResponse('Receipts are unavailable.', 503);
  }
  if (!RECEIPT_ID.test(receiptId)) {
    return errorResponse('Invalid receipt.', 400);
  }
  try {
    const upstream = await fetch(`${PHALA_GATEWAY_URL}/aci/receipts/${encodeURIComponent(receiptId)}`, {
      headers: { Authorization: `Bearer ${provider.apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (upstream.status === 404) return errorResponse('Receipt not found.', 404);
    if (!upstream.ok) return errorResponse('Receipt unavailable.', 502);
    return new Response(await upstream.text(), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    return errorResponse('Receipt unavailable.', 502);
  }
}
