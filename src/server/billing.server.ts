import '@tanstack/react-start/server-only';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../convex/_generated/api';
import type { BillingPricing } from './models.server';

// Server-to-Convex metering. Only token counts and costs are sent; never
// prompts or replies.

export type UsageOutcome =
  | { kind: 'usage'; inputTokens: number; cachedInputTokens?: number; outputTokens: number }
  | { kind: 'estimate'; inputTokens: number; outputTokens: number }
  | { kind: 'release' };

function billingConfig() {
  const url = (process.env.CONVEX_URL ?? process.env.VITE_CONVEX_URL)?.trim();
  const serverSecret = process.env.BILLING_SERVER_SECRET?.trim();
  return url && serverSecret ? { url, serverSecret } : null;
}

export function billingConfigured() {
  return billingConfig() !== null;
}

// Holds the request's worst-case cost against the caller's credit.
export async function reserveCredit(
  token: string,
  args: {
    requestId: string;
    modelId: string;
    pricing: BillingPricing;
    estimatedInputTokens: number;
    maxOutputTokens: number;
  },
): Promise<'reserved' | 'insufficientCredit'> {
  const config = billingConfig();
  if (!config) throw new Error('Billing is not configured.');
  // Request-scoped client: never share an authenticated client between requests.
  const convex = new ConvexHttpClient(config.url);
  convex.setAuth(token);
  const result = await convex.mutation(api.billing.mutations.usage.reserve, {
    serverSecret: config.serverSecret,
    ...args,
  });
  return result.ok ? 'reserved' : 'insufficientCredit';
}

// Charges the finished request. Unauthenticated, since the user's token may
// expire mid-reply. Retries once; a reservation that is never settled is
// charged in full by the sweep cron.
export async function settleUsage(requestId: string, outcome: UsageOutcome) {
  const config = billingConfig();
  if (!config) return;
  const convex = new ConvexHttpClient(config.url);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await convex.mutation(api.billing.mutations.usage.settle, {
        serverSecret: config.serverSecret,
        requestId,
        outcome,
      });
      return;
    } catch {
      // Never log: errors may echo arguments.
    }
  }
}
