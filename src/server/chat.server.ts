import '@tanstack/react-start/server-only';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from 'ai';
import { z } from 'zod';

// Accept text conversations only. Never accept a client-selected provider or system prompt.
const chatRequestSchema = z.object({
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
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 401 || error.statusCode === 403) {
      return 'Phala rejected the API key. Check the server’s PHALA_API_KEY.';
    }
    if (error.statusCode === 429) {
      return 'Phala is currently rate-limiting requests. Wait a moment and retry.';
    }
  }
  return 'The reply could not be completed. Please retry.';
}

export async function handleChat(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse('Cross-origin chat requests are not allowed.', 403);
  }

  const apiKey = process.env.PHALA_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      'Chat is not configured yet. Add PHALA_API_KEY to the server environment.',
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

  const phala = createOpenAICompatible({
    name: 'phala',
    baseURL: 'https://inference.phala.com/v1',
    apiKey,
  });

  try {
    const result = streamText({
      model: phala.chatModel('z-ai/glm-5.3-flash'),
      messages,
      providerOptions: { phala: { provider: { aci_verified: true } } },
      abortSignal: request.signal,
      maxOutputTokens: 4096,
      maxRetries: 1,
      // Suppress SDK error logging; provider errors can contain request content.
      onError: () => {},
    });

    return createUIMessageStreamResponse({
      headers: { 'Cache-Control': 'no-store' },
      stream: toUIMessageStream({
        stream: result.stream,
        sendReasoning: false,
        onError: streamError,
      }),
    });
  } catch (error) {
    return errorResponse(streamError(error), 502);
  }
}
