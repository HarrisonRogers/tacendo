import '@tanstack/react-start/server-only';
import { createHmac } from 'node:crypto';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@convex/_generated/api';
import type { BillingPricing } from './models.server';

// Server-to-Convex metering. Only token counts and costs are sent; never
// prompts or replies.

export type UsageOutcome =
  | { kind: 'usage'; inputTokens: number; cachedInputTokens?: number; outputTokens: number }
  | { kind: 'estimate'; inputTokens: number; outputTokens: number }
  | { kind: 'release' };

export function billingConfig() {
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
  await settle(api.billing.mutations.usage.settle, requestId, outcome);
}

// A keyed hash under the server secret, separated by purpose, for values
// that must not be guessable or linkable without the secret.
export function serverHmac(purpose: string, value: string) {
  const config = billingConfig();
  if (!config) throw new Error('Billing is not configured.');
  return createHmac('sha256', config.serverSecret).update(`${purpose}\0${value}`).digest('hex');
}

// Gives a visitor without a wallet one free message, if their daily quota
// and the daily budget for free messages allow it.
export async function claimGuestMessage(args: {
  requestId: string;
  clientHash: string;
  pricing: BillingPricing;
  estimatedInputTokens: number;
  maxOutputTokens: number;
}): Promise<'claimed' | 'clientLimit' | 'budget'> {
  const config = billingConfig();
  if (!config) throw new Error('Billing is not configured.');
  const convex = new ConvexHttpClient(config.url);
  const result = await convex.mutation(api.guests.mutations.quota.claim, {
    serverSecret: config.serverSecret,
    ...args,
  });
  return result.ok ? 'claimed' : result.reason;
}

// Charges a finished free message to the daily budget, or gives it back if
// nothing was generated. One that's never settled keeps its worst-case hold.
export async function settleGuestMessage(requestId: string, outcome: UsageOutcome) {
  await settle(api.guests.mutations.quota.settle, requestId, outcome);
}

async function settle(
  mutation: typeof api.billing.mutations.usage.settle | typeof api.guests.mutations.quota.settle,
  requestId: string,
  outcome: UsageOutcome,
) {
  const config = billingConfig();
  if (!config) return;
  const convex = new ConvexHttpClient(config.url);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await convex.mutation(mutation, {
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
