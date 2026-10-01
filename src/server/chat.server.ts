import '@tanstack/react-start/server-only';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  RetryError,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from 'ai';
import { z } from 'zod';
import { verifyPrivySession } from './auth.server';
import { billingConfigured, reserveCredit, settleUsage, type UsageOutcome } from './billing.server';
import {
  type BillingPricing,
  defaultPhalaModel,
  PHALA_BASE_URL,
  readBillingPricing,
  readPhalaModels,
} from './models.server';

const MAX_OUTPUT_TOKENS = 8192;
// Reasoning models can think for minutes before writing their answer.
const REPLY_TIMEOUT_MS = 120_000;
const REASONING_REPLY_TIMEOUT_MS = 300_000;

// Rough token count for a reply that ended without usage (~3 characters per
// token; errs toward charging slightly more than Phala did).
function estimateTokens(characters: number) {
  return Math.ceil(characters / 3);
}

// Accept text conversations only. Never accept a client-selected provider or system prompt.
const chatRequestSchema = z.object({
  model: z.string().trim().min(1).max(256).optional(),
  effort: z.enum(['low', 'medium', 'high']).optional(),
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
      return 'Phala could not verify the selected model’s confidential server. Retry later or choose another model.';
    }
    if (error.statusCode === 401 || error.statusCode === 403) {
      return 'Phala rejected the API key. Check the server’s PHALA_API_KEY.';
    }
    if (error.statusCode === 429) {
      return 'Phala is currently rate-limiting requests. Wait a moment and retry.';
    }
    if (error.statusCode != null && error.statusCode >= 500) {
      return 'Phala’s model service is currently unavailable. Retry later or choose another model.';
    }
  }
  return 'The reply could not be completed. Please retry.';
}

export async function handleChat(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse('Cross-origin chat requests are not allowed.', 403);
  }

  // Fail closed: Phala is never called without a verified Privy session.
  const session = await verifyPrivySession(request);
  if (!session.ok) {
    return errorResponse(session.message, session.status);
  }

  const apiKey = process.env.PHALA_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      'Chat is not configured yet. Add PHALA_API_KEY to the server environment.',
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
    const raw = await request.text();
    if (raw.length > 512_000) {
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
      'Send a text message, or start a new chat if this conversation is too long.',
      400,
    );
  }

  // Reasoning and UI metadata are not replayed as conversation content.
  const messages = parsed.data.messages
    .map((message) => ({
      role: message.role,
      content: message.parts
        .flatMap((part) => (part.type === 'text' ? [part.text] : []))
        .join('\n'),
    }))
    .filter((message) => message.content.trim());
  if (!messages.length || messages.at(-1)?.role !== 'user') {
    return errorResponse('A user message is required.', 400);
  }

  let modelId: string;
  let reasoningEffort: 'low' | 'medium' | 'high' | undefined;
  let reasons: boolean;
  let pricing: BillingPricing | null;
  try {
    const models = await readPhalaModels();
    modelId = parsed.data.model ?? defaultPhalaModel(models);
    const model = models.find(model => model.key === modelId);
    if (!model) {
      return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
    }
    if (parsed.data.effort && !model.supportsReasoningEffort) {
      return errorResponse('This model does not support adjustable effort. Reload the page and try again.', 400);
    }
    reasoningEffort = model.supportsReasoningEffort ? parsed.data.effort ?? 'low' : undefined;
    reasons = model.reasons;
    pricing = await readBillingPricing(modelId);
  } catch {
    return errorResponse('Unable to load Phala models. Please retry.', 503);
  }
  if (!pricing) {
    return errorResponse('This model is no longer available. Reload the page and choose another model.', 400);
  }

  // Hold the worst case before calling Phala: at most about one token per
  // input character, plus the output cap.
  const requestId = crypto.randomUUID();
  const inputCharacters = messages.reduce((total, message) => total + message.content.length, 0);
  try {
    const reservation = await reserveCredit(session.token, {
      requestId,
      modelId,
      pricing,
      estimatedInputTokens: inputCharacters + messages.length * 16,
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
      inputTokens: estimateTokens(inputCharacters),
      outputTokens: estimateTokens(outputCharacters),
    });

  const phala = createOpenAICompatible({
    name: 'phala',
    baseURL: PHALA_BASE_URL,
    apiKey,
    // Streams token usage in the final chunk, which billing depends on.
    includeUsage: true,
  });

  try {
    const result = streamText({
      model: phala.chatModel(modelId),
      messages,
      providerOptions: {
        phala: {
          provider: { aci_verified: true },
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
      // Phala still bills for what it generated before the user stopped.
      onAbort: settleEstimate,
      // Suppress SDK error logging; provider errors can contain request content.
      // A failure before any output was never billed by Phala.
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
        onError: streamError,
      }),
    });
  } catch (error) {
    settle({ kind: 'release' });
    return errorResponse(streamError(error), 502);
  }
}
