import '@tanstack/react-start/server-only';
import { z } from 'zod';
import { PHALA_GATEWAY_URL } from '../lib/confidentialChat';
import { decisionAnswer, decisionForm, systemOneBody, type DecisionResponse } from '../lib/decisions';
import { verifySession } from './auth.server';
import { readBody } from './chat.server';
import { billingConfigured, reserveCredit, settleUsage } from './billing.server';
import { readInferenceProvider } from './inference.server';
import { readDecisionModel } from './models.server';

// Relays one question from the Decide page to a decision model on Phala's
// gateway (POST /v1/systemone), which runs it in a TEE. Unlike /api/chat,
// these requests aren't end-to-end encrypted (the browser only encrypts chat
// completions for the gateway), so this server reads the question and answer
// as it passes them on over TLS. It never logs or stores them; only token counts reach
// billing. The Decide page and the security docs say so.

const MAX_REQUEST_BYTES = 64 * 1024;
const DECISION_TIMEOUT_MS = 30_000;
// A decision's output is a few tokens of probabilities.
const MAX_DECISION_OUTPUT_TOKENS = 256;

function errorResponse(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const systemOneResponse = z.object({
  answers: z.object({ answer: decisionAnswer }),
  usage: z.object({
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
  }).nullish(),
});

// Only the status is inspected; the provider's error body is never exposed or logged.
function upstreamErrorResponse(status: number) {
  if (status === 400 || status === 422) {
    return errorResponse('The model couldn’t answer that question as written. Shorten the details or reword it, then retry.', 400);
  }
  if (status === 401 || status === 402 || status === 403) {
    return errorResponse('Decisions are temporarily unavailable. Please try again later.', 503);
  }
  if (status === 429 || status === 529) {
    return errorResponse('The decision model is busy right now. Wait a moment and retry.', 429);
  }
  return errorResponse('The decision model is currently unavailable. Please retry later.', 502);
}

export async function handleDecide(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse('Cross-origin requests are not allowed.', 403);
  }
  if (!request.headers.has('authorization')) {
    return errorResponse('Connect your wallet to make decisions.', 401);
  }
  const session = await verifySession(request);
  if (!session.ok) return errorResponse(session.message, session.status);

  const provider = readInferenceProvider();
  if (provider.name !== 'phala' || !provider.apiKey || !billingConfigured()) {
    return errorResponse('Decisions are not configured yet. Please try again later.', 503);
  }

  let body: unknown;
  try {
    const text = await readBody(request, MAX_REQUEST_BYTES);
    if (text === null) return errorResponse('This question is too long.', 413);
    body = JSON.parse(text);
  } catch {
    return errorResponse('Invalid decision request.', 400);
  }
  const parsed = decisionForm.safeParse(body);
  if (!parsed.success) {
    return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid decision request.', 400);
  }
  const decision = parsed.data;
  const modelId = decision.model;

  let model: Awaited<ReturnType<typeof readDecisionModel>>;
  try {
    model = await readDecisionModel(modelId, provider);
  } catch {
    return errorResponse('Unable to load models. Please retry.', 503);
  }
  if (!model) {
    return errorResponse('This decision model is no longer available. Reload the page.', 400);
  }

  const forwarded = JSON.stringify(systemOneBody(decision));
  // At most about one token per input byte, plus the question's framing.
  const estimatedInputTokens = new TextEncoder().encode(forwarded).byteLength + 64;
  const requestId = crypto.randomUUID();
  try {
    const reservation = await reserveCredit(session.token, {
      requestId,
      modelId,
      pricing: model.pricing,
      estimatedInputTokens,
      maxOutputTokens: MAX_DECISION_OUTPUT_TOKENS,
    });
    if (reservation === 'insufficientCredit') {
      return errorResponse('You don’t have enough credit for this decision. Top up to keep deciding.', 402);
    }
  } catch {
    return errorResponse('Unable to check your credit right now. Please retry.', 503);
  }

  const startedAt = performance.now();
  let upstream: Response;
  try {
    upstream = await fetch(`${PHALA_GATEWAY_URL}/systemone`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${provider.apiKey}`, 'Content-Type': 'application/json' },
      body: forwarded,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(DECISION_TIMEOUT_MS)]),
    });
  } catch {
    void settleUsage(requestId, { kind: 'release' });
    return errorResponse('The decision model is currently unavailable. Please retry later.', 502);
  }
  if (!upstream.ok) {
    await upstream.body?.cancel().catch(() => {});
    void settleUsage(requestId, { kind: 'release' });
    return upstreamErrorResponse(upstream.status);
  }

  let result: z.infer<typeof systemOneResponse>;
  try {
    result = systemOneResponse.parse(await upstream.json());
  } catch {
    // The provider ran the question but its answer can't be shown, so it's
    // charged at the estimate.
    void settleUsage(requestId, { kind: 'estimate', inputTokens: estimatedInputTokens, outputTokens: 0 });
    return errorResponse('The decision model sent an answer this page can’t read. Please retry.', 502);
  }
  const latencyMs = Math.round(performance.now() - startedAt);
  void settleUsage(requestId, result.usage
    ? { kind: 'usage', inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens }
    : { kind: 'estimate', inputTokens: estimatedInputTokens, outputTokens: 0 });

  const response: DecisionResponse = { answer: result.answers.answer, latencyMs };
  return new Response(JSON.stringify(response), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
