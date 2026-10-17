import '@tanstack/react-start/server-only';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { MAX_IMAGES_PER_CHAT } from '../lib/attachments';
import {
  MAX_OUTPUT_TOKENS,
  MAX_REQUEST_BYTES,
  PHALA_GATEWAY_URL,
  RECEIPT_HEADER,
  RECEIPT_ID,
  RECEIPT_TOKEN,
  RECEIPT_TOKEN_HEADER,
  e2eeHeaders,
  encryptedChatRequest,
  type EncryptedChatRequest,
} from '../lib/confidentialChat';
import { E2EE_VERSION, plaintextBytes } from '../lib/e2ee';
import {
  GUEST_MAX_MESSAGE_BYTES,
  GUEST_MAX_OUTPUT_TOKENS,
  GUEST_MAX_REPLY_BYTES,
  GUEST_MESSAGE_LIMIT,
} from '../lib/guest';
import { verifySession } from './auth.server';
import {
  billingConfigured,
  claimGuestMessage,
  reserveCredit,
  serverHmac,
  settleGuestMessage,
  settleUsage,
  type UsageOutcome,
} from './billing.server';
import { guestClientHash } from './guest.server';
import { readInferenceProvider } from './inference.server';
import { readBillingPricing, readModels } from './models.server';

// Relays end-to-end encrypted chat requests between the browser and Phala's
// attested gateway (src/lib/confidentialTransport.ts). Every prompt, file and
// reply passing through here is ciphertext only the gateway's TEE and the
// user's browser can read: this server checks the caller, model, size and
// credit, adds the API key, forwards the request byte for byte, and meters the
// reply from the token usage the gateway reports in the clear. It never sees
// readable content, and refuses requests that carry any.
//
// A request without a session is a free message from a visitor who hasn't
// connected a wallet. Instead of credit, it's held to the limits in
// src/lib/guest.ts, a daily quota per visitor and a daily budget across all
// of them (convex/guests).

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
export async function readBody(request: Request, limit: number) {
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

// Shown when a visitor has used their free messages; the browser answers a
// 401 from the guest path by asking them to connect a wallet.
const GUEST_LIMIT_MESSAGE = 'You’ve used your free messages. Connect your wallet to keep chatting.';

// Why a free message can't be sent, if it can't: free messages are short
// text only, to the end of a short conversation.
function guestRefusal(request: EncryptedChatRequest): { message: string; status: 400 | 401 } | null {
  if (request.reasoning_effort) {
    return { message: 'Connect your wallet to choose a reasoning setting.', status: 400 };
  }
  let userMessages = 0;
  for (const message of request.messages) {
    if (message.role === 'system') continue;
    if (message.role === 'assistant') {
      const text = typeof message.content === 'string' ? message.content : message.content[0].text;
      if (plaintextBytes(text) > GUEST_MAX_REPLY_BYTES) {
        return { message: 'This conversation is too long for a free message. Connect your wallet to continue it.', status: 400 };
      }
      continue;
    }
    userMessages++;
    for (const part of message.content) {
      if (part.type === 'image_url') {
        return { message: 'Connect your wallet to send images.', status: 400 };
      }
      if (plaintextBytes(part.text) > GUEST_MAX_MESSAGE_BYTES) {
        return { message: 'Free messages are limited to a few paragraphs. Shorten it, or connect your wallet to send more.', status: 400 };
      }
    }
  }
  return userMessages > GUEST_MESSAGE_LIMIT ? { message: GUEST_LIMIT_MESSAGE, status: 401 } : null;
}

// Lets whoever received a reply fetch its receipt, which only this server's
// API key can read, without signing in.
function receiptToken(receiptId: string) {
  return serverHmac('receipt/v1', receiptId);
}

function validReceiptToken(receiptId: string, token: string | null) {
  if (!token || !RECEIPT_TOKEN.test(token)) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(receiptToken(receiptId)));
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

  // Fail closed: a request with a token is never served unless the session
  // verifies. One without is a free message, metered below.
  const guest = !request.headers.has('authorization');
  const session = guest ? null : await verifySession(request);
  if (session && !session.ok) {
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
  // A signed-in workspace whose token is missing sends the full reply cap;
  // that's never a free message.
  if (guest && chat.max_tokens !== GUEST_MAX_OUTPUT_TOKENS) {
    return errorResponse('Sign in with your Solana wallet to chat.', 401);
  }
  if (!guest && chat.max_tokens !== MAX_OUTPUT_TOKENS) {
    return errorResponse('This page is out of date. Reload it to send messages.', 400);
  }
  if (guest) {
    const refusal = guestRefusal(chat);
    if (refusal) return errorResponse(refusal.message, refusal.status);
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
    if (guest && !model.guestAllowed) {
      return errorResponse('Connect your wallet to use this model, or choose one offered for free messages.', 400);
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
  const estimatedInputTokens = textBytes + chat.messages.length * 16 + imageTokens;
  if (!session) {
    // A free message is counted, and its worst case held against the daily
    // budget, before inference is called.
    try {
      const claim = await claimGuestMessage({
        requestId,
        clientHash: guestClientHash(request),
        pricing,
        estimatedInputTokens,
        maxOutputTokens: GUEST_MAX_OUTPUT_TOKENS,
      });
      if (claim === 'clientLimit') return errorResponse(GUEST_LIMIT_MESSAGE, 401);
      if (claim === 'budget') {
        return errorResponse('Free messages are paused for today. Connect your wallet to keep chatting.', 401);
      }
    } catch {
      return errorResponse('Unable to send a free message right now. Please retry.', 503);
    }
  } else {
    try {
      const reservation = await reserveCredit(session.token, {
        requestId,
        modelId,
        pricing,
        estimatedInputTokens,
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
  }

  // Settles exactly once, whichever way the stream ends.
  let settled = false;
  const settle = (outcome: UsageOutcome) => {
    if (settled) return;
    settled = true;
    void (guest ? settleGuestMessage : settleUsage)(requestId, outcome);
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
      ...(receiptId && RECEIPT_ID.test(receiptId)
        ? { [RECEIPT_HEADER]: receiptId, [RECEIPT_TOKEN_HEADER]: receiptToken(receiptId) }
        : {}),
    },
  });
}

// Fetches the gateway's signed receipt for a reply, which only the API key
// that made the request can read. Receipts hold hashes and routing facts, never
// content; the browser verifies the signature itself, so this can only
// withhold a receipt, not alter one. The token sent with the reply proves the
// caller received it; without one, a verified session is needed.
export async function handleReceipt(request: Request, receiptId: string) {
  if (!RECEIPT_ID.test(receiptId)) {
    return errorResponse('Invalid receipt.', 400);
  }
  if (!billingConfigured() || !validReceiptToken(receiptId, request.headers.get(RECEIPT_TOKEN_HEADER))) {
    const session = await verifySession(request);
    if (!session.ok) {
      return errorResponse(session.message, session.status);
    }
  }
  const provider = readInferenceProvider();
  if (provider.name !== 'phala' || !provider.apiKey) {
    return errorResponse('Receipts are unavailable.', 503);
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
