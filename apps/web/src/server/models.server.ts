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

function toListedModel({ pricing: _pricing, ...model }: StoredModel) {
  return model;
}

type StoredCatalog = NonNullable<FunctionReturnType<typeof api.models.queries.catalog.withPricing>>;
type StoredModel = StoredCatalog['models'][number];
type StoredDecisionModel = StoredCatalog['decisionModels'][number];
type Model = ReturnType<typeof withReasoningControl<ListedCatalog['models'][number]>>;

// The catalog as api.models.queries.catalog.list returns it to browsers.
export type ListedCatalog = NonNullable<FunctionReturnType<typeof api.models.queries.catalog.list>>;

// Pricing is kept server-side, out of the model list sent to clients.
type Catalog = {
  provider: InferenceProvider['name'];
  listed: ListedCatalog;
  models: Model[];
  pricing: Map<string, BillingPricing>;
  decisionModels: Map<string, StoredDecisionModel>;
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

// The model list the /chat page loads with, so the composer has its models
// before the browser's Convex connection (which waits on sign-in) is up.
// Null if it can't be read; the page then waits for the live query.
export async function readListedCatalog(provider = readInferenceProvider()): Promise<ListedCatalog | null> {
  try {
    return (await readCatalog(provider)).listed;
  } catch {
    return null;
  }
}

// A decision model the Decide page offers (convex/models), with its billing
// price; null if it isn't offered.
export async function readDecisionModel(modelId: string, provider = readInferenceProvider()) {
  return (await readCatalog(provider)).decisionModels.get(modelId) ?? null;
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
    const listed = { defaultModel: stored.defaultModel, models: stored.models.map(toListedModel) };
    const catalog = {
      provider: stored.provider,
      listed,
      models: listed.models.map(withReasoningControl),
      pricing: new Map(stored.models.map(model => [model.key, model.pricing])),
      decisionModels: new Map(stored.decisionModels.map(model => [model.key, model])),
      expiresAt: Date.now() + 60_000,
    };
    cache = catalog;
    return catalog;
  } catch {
    // Never forward internal errors to the browser.
    throw new Error('Unable to load models. Please retry.');
  }
}
