import '@tanstack/react-start/server-only';
import { z } from 'zod';
import { readInferenceProvider, type InferenceProvider } from './inference.server';
import { standardReasoningControl, type ReasoningControl } from '../lib/reasoning';
import { GUEST_MODEL_COUNT } from '../lib/guest';

// Phala's decimal USD-per-token price, parsed exactly into USD nanos per
// million tokens (price x 10^15), rounded up: "0.00000044" -> 440_000_000n.
// Never goes through Number, so billing has no float error.
function nanosPerMillion(value: string | number | undefined): bigint | null {
  if (value === undefined) return null;
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
  if (!match) return null;
  const [, whole, fraction = '', exponentText = '0'] = match;
  const exponent = Number(exponentText);
  if (Math.abs(exponent) > 30) return null;
  const digits = BigInt(whole + fraction);
  const scale = 15 + exponent - fraction.length;
  if (scale >= 0) return digits * 10n ** BigInt(scale);
  const divisor = 10n ** BigInt(-scale);
  return (digits + divisor - 1n) / divisor;
}

const priceSchema = z.union([z.string(), z.number()]).optional().catch(undefined);

const companies = new Map([
  ['deepseek', 'DeepSeek'], ['google', 'Google'], ['meta', 'Meta'],
  ['meta-llama', 'Meta'], ['moonshotai', 'Moonshot AI'], ['nvidia', 'NVIDIA'],
  ['openai', 'OpenAI'], ['phala', 'Phala'], ['qwen', 'Qwen (Alibaba)'], ['z-ai', 'Z.ai'],
  ['zai-org', 'Z.ai'], ['anthropic', 'Anthropic'], ['nearai', 'NEAR AI'],
  ['x-ai', 'xAI'],
]);

const catalogSchema = z.object({
  data: z.array(z.object({
    id: z.string().min(1),
    name: z.string().optional(),
    is_tee: z.boolean(),
    input_modalities: z.array(z.string()),
    output_modalities: z.array(z.string()),
    supported_parameters: z.array(z.string()).optional().default([]),
    pricing: z.object({
      prompt: priceSchema,
      completion: priceSchema,
      input_cache_read: priceSchema,
    }).nullish().catch(null),
  })),
});

// NEAR's /model/list includes privacy metadata missing from /models.
const nearPriceSchema = z.object({
  amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  scale: z.number().int().min(0).max(30),
  currency: z.literal('USD'),
}).nullish().catch(null);

const nearCatalogSchema = z.object({
  models: z.array(z.object({
    modelId: z.string().min(1),
    inputCostPerToken: nearPriceSchema,
    outputCostPerToken: nearPriceSchema,
    cacheReadCostPerToken: nearPriceSchema,
    metadata: z.object({
      modelDisplayName: z.string(),
      verifiable: z.boolean(),
      attestationSupported: z.boolean(),
      providerType: z.string(),
      isReady: z.boolean().nullish(),
      architecture: z.object({
        inputModalities: z.array(z.string()),
        outputModalities: z.array(z.string()),
      }).nullish(),
      supportedSamplingParameters: z.array(z.string()).optional().default([]),
      supportedFeatures: z.array(z.string()).optional().default([]),
    }),
  })),
  total: z.number().int().nonnegative(),
});

function nearNanosPerMillion(price: z.infer<typeof nearPriceSchema>): bigint | null {
  if (!price) return null;
  const amount = BigInt(price.amount);
  const scale = 15 - price.scale;
  if (scale >= 0) return amount * 10n ** BigInt(scale);
  const divisor = 10n ** BigInt(-scale);
  return (amount + divisor - 1n) / divisor;
}

async function readNearCatalog(provider: InferenceProvider, signal: AbortSignal) {
  const data: z.infer<typeof nearCatalogSchema>['models'] = [];
  for (let offset = 0; ; ) {
    const response = await fetch(`${provider.baseURL}/model/list?limit=100&offset=${offset}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Catalog request failed.');
    const page = nearCatalogSchema.parse(await response.json());
    data.push(...page.models);
    offset += page.models.length;
    if (offset >= page.total) break;
    if (!page.models.length) throw new Error('Incomplete model catalog.');
  }
  return data;
}

type Model = {
  key: string;
  name: string;
  company: string;
  privacy: 'Private TEE' | 'Attested TEE' | 'Incognito';
  // USD per million tokens, for display. Billing uses BillingPricing.
  inputPrice: number;
  outputPrice: number;
  supportsReasoningEffort: boolean;
  reasoning: ReasoningControl | null;
  // Thinks before answering, so replies can take much longer to finish.
  reasons: boolean;
  // Reads attached images. Text files work with every model.
  acceptsImages: boolean;
  // Offered for free messages to visitors who haven't connected a wallet.
  guestAllowed: boolean;
};

// Matches billingModelPricing in convex/billing/schemas/billingSchema.ts.
export type BillingPricing = {
  inputUsdNanosPerMillion: bigint;
  outputUsdNanosPerMillion: bigint;
  cachedInputUsdNanosPerMillion?: bigint;
};

// Pricing is kept server-side, out of the model list sent to the browser.
type Catalog = { models: Model[]; pricing: Map<string, BillingPricing> };
const caches = new Map<InferenceProvider['name'], Catalog & { expiresAt: number }>();
const pendingCatalogs = new Map<InferenceProvider['name'], Promise<Catalog>>();

function usdPerMillion(nanos: bigint) {
  return Number(nanos) / 1e9;
}

export async function readModels(provider = readInferenceProvider()): Promise<Model[]> {
  return (await readCatalog(provider)).models;
}

export async function readBillingPricing(modelId: string, provider = readInferenceProvider()): Promise<BillingPricing | null> {
  return (await readCatalog(provider)).pricing.get(modelId) ?? null;
}

async function readCatalog(provider: InferenceProvider): Promise<Catalog> {
  const cache = caches.get(provider.name);
  if (cache && cache.expiresAt > Date.now()) return cache;
  const pending = pendingCatalogs.get(provider.name);
  if (pending) return pending;

  const request = (async () => {
    try {
      const signal = AbortSignal.timeout(10_000);
      const entries = provider.name === 'near'
        ? (await readNearCatalog(provider, signal)).map(model => {
            const isTee = model.metadata.verifiable && model.metadata.attestationSupported &&
              ['vllm', 'chutes'].includes(model.metadata.providerType);
            const privacy: Model['privacy'] = !isTee
              ? 'Incognito'
              : model.metadata.providerType === 'chutes' ? 'Attested TEE' : 'Private TEE';
            return {
              id: model.modelId,
              name: model.metadata.modelDisplayName,
              // Classify privacy for display; NEAR's Incognito routes are allowed.
              is_tee: isTee,
              privacy,
              input_modalities: model.metadata.architecture?.inputModalities ?? [],
              output_modalities: model.metadata.architecture?.outputModalities ?? [],
              supported_parameters: model.metadata.supportedSamplingParameters,
              reasons: model.metadata.supportedFeatures.includes('reasoning'),
              // Exclude embeddings, rerankers and privacy classifiers from chat.
              // External chat models may omit their sampling metadata. Keep all
              // listed chat models, including those currently marked not ready.
              available: model.metadata.providerType === 'external' ||
                model.metadata.supportedSamplingParameters.includes('max_tokens'),
              input: nearNanosPerMillion(model.inputCostPerToken),
              output: nearNanosPerMillion(model.outputCostPerToken),
              cachedInput: nearNanosPerMillion(model.cacheReadCostPerToken),
            };
          })
        : await (async () => {
            const response = await fetch(`${provider.baseURL}/models?tee=true`, {
              signal,
              headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error('Catalog request failed.');
            return catalogSchema.parse(await response.json()).data.map(model => ({
              ...model,
              privacy: 'Private TEE' as const,
              reasons: model.supported_parameters.includes('reasoning'),
              available: true,
              input: nanosPerMillion(model.pricing?.prompt),
              output: nanosPerMillion(model.pricing?.completion),
              cachedInput: nanosPerMillion(model.pricing?.input_cache_read),
            }));
          })();
      const models: Model[] = [];
      const pricing = new Map<string, BillingPricing>();
      for (const model of entries) {
        if (!model.available || (provider.name === 'phala' && !model.is_tee) ||
          !model.input_modalities.includes('text') || !model.output_modalities.includes('text')) continue;
        // Models without a price can't be billed, so they aren't offered.
        const { input, output, cachedInput } = model;
        if (input === null || output === null) continue;
        pricing.set(model.id, {
          inputUsdNanosPerMillion: input,
          outputUsdNanosPerMillion: output,
          ...(cachedInput !== null ? { cachedInputUsdNanosPerMillion: cachedInput } : {}),
        });
        const reasoning = model.supported_parameters.includes('reasoning_effort')
          ? standardReasoningControl : null;
        models.push({
          key: model.id,
          name: model.name?.trim() || model.id,
          company: companies.get(model.id.split('/')[0].toLowerCase()) ?? model.id.split('/')[0],
          privacy: model.privacy,
          inputPrice: usdPerMillion(input),
          outputPrice: usdPerMillion(output),
          supportsReasoningEffort: reasoning !== null,
          reasoning,
          reasons: reasoning !== null || model.reasons,
          acceptsImages: model.input_modalities.includes('image'),
          guestAllowed: false,
        });
      }
      const guestKeys = guestModelKeys(models);
      for (const model of models) model.guestAllowed = guestKeys.has(model.key);
      models.sort((a, b) => a.name.localeCompare(b.name));
      const catalog = { models, pricing, expiresAt: Date.now() + 60_000 };
      caches.set(provider.name, catalog);
      return catalog;
    } catch {
      // Never forward provider response bodies or internal errors to the browser.
      throw new Error('Unable to load models. Please retry.');
    } finally {
      pendingCatalogs.delete(provider.name);
    }
  })();

  pendingCatalogs.set(provider.name, request);
  return request;
}

// The cheapest models that answer without reasoning, which would spend the
// small free reply limit thinking. GUEST_MODELS (comma-separated model IDs)
// pins the list instead.
function guestModelKeys(models: Model[]) {
  const pinned = process.env.GUEST_MODELS?.split(',').map(key => key.trim()).filter(Boolean);
  if (pinned?.length) return new Set(pinned.filter(key => models.some(model => model.key === key)));
  return new Set(models
    .filter(model => !model.reasons)
    .sort((a, b) => (a.inputPrice + a.outputPrice) - (b.inputPrice + b.outputPrice))
    .slice(0, GUEST_MODEL_COUNT)
    .map(model => model.key));
}

export function defaultModel(models: Model[], provider = readInferenceProvider()) {
  const preferred = provider.defaultModel;
  return models.find(model => model.key === preferred)?.key ?? models[0]?.key ?? '';
}
