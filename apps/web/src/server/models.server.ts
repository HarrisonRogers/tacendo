import '@tanstack/react-start/server-only';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { billingConfig } from './billing.server';
import { readInferenceProvider, type InferenceProvider } from './inference.server';
import { withReasoningControl } from '../lib/reasoning';

// The catalog Convex keeps (convex/models), refreshed hourly from the
// provider. This server never calls the provider's catalog itself.

// Matches billingModelPricing in convex/billing/schemas/billingSchema.ts.
export type BillingPricing = {
  inputUsdNanosPerMillion: bigint;
  outputUsdNanosPerMillion: bigint;
  cachedInputUsdNanosPerMillion?: bigint;
};

function toModel({ pricing: _pricing, ...model }: StoredModel) {
  return withReasoningControl(model);
}

type StoredCatalog = NonNullable<FunctionReturnType<typeof api.models.queries.catalog.withPricing>>;
type StoredModel = StoredCatalog['models'][number];
type Model = ReturnType<typeof toModel>;

// Pricing is kept server-side, out of the model list sent to clients.
type Catalog = {
  provider: InferenceProvider['name'];
  models: Model[];
  pricing: Map<string, BillingPricing>;
};

// Each server instance rereads Convex at most once a minute.
let cache: (Catalog & { expiresAt: number }) | null = null;
let pending: Promise<Catalog> | null = null;

async function fetchStoredCatalog() {
  const config = billingConfig();
  if (!config) throw new Error('Convex is not configured.');
  const convex = new ConvexHttpClient(config.url);
  return await convex.query(api.models.queries.catalog.withPricing, { serverSecret: config.serverSecret });
}

export async function readModels(provider = readInferenceProvider()): Promise<Model[]> {
  return (await readCatalog(provider)).models;
}

export async function readBillingPricing(modelId: string, provider = readInferenceProvider()): Promise<BillingPricing | null> {
  return (await readCatalog(provider)).pricing.get(modelId) ?? null;
}

async function readCatalog(provider: InferenceProvider): Promise<Catalog> {
  const catalog = cache && cache.expiresAt > Date.now()
    ? cache
    : await (pending ??= loadCatalog().finally(() => { pending = null; }));
  // A catalog from the other provider would offer and bill the wrong models.
  if (catalog.provider !== provider.name) throw new Error('Unable to load models. Please retry.');
  return catalog;
}

async function loadCatalog(): Promise<Catalog> {
  try {
    const stored = await fetchStoredCatalog();
    if (!stored) throw new Error('No catalog has been stored yet.');
    const catalog = {
      provider: stored.provider,
      models: stored.models.map(toModel),
      pricing: new Map(stored.models.map(model => [model.key, model.pricing])),
      expiresAt: Date.now() + 60_000,
    };
    cache = catalog;
    return catalog;
  } catch {
    // Never forward internal errors to the browser.
    throw new Error('Unable to load models. Please retry.');
  }
}
