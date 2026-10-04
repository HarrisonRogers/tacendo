import '@tanstack/react-start/server-only';
import { z } from 'zod';

export const PHALA_BASE_URL = 'https://inference.phala.com/v1';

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

type Model = {
  key: string;
  name: string;
  company: string;
  // USD per million tokens, for display. Billing uses BillingPricing.
  inputPrice: number;
  outputPrice: number;
  supportsReasoningEffort: boolean;
  // Thinks before answering, so replies can take much longer to finish.
  reasons: boolean;
  // Reads attached images. Text files work with every model.
  acceptsImages: boolean;
};

// Matches billingModelPricing in convex/billing/schemas/billingSchema.ts.
export type BillingPricing = {
  inputUsdNanosPerMillion: bigint;
  outputUsdNanosPerMillion: bigint;
  cachedInputUsdNanosPerMillion?: bigint;
};

// Pricing is kept server-side, out of the model list sent to the browser.
type Catalog = { models: Model[]; pricing: Map<string, BillingPricing> };
let cache: (Catalog & { expiresAt: number }) | undefined;
let pending: Promise<Catalog> | undefined;

function usdPerMillion(nanos: bigint) {
  return Number(nanos) / 1e9;
}

export async function readPhalaModels(): Promise<Model[]> {
  return (await readCatalog()).models;
}

export async function readBillingPricing(modelId: string): Promise<BillingPricing | null> {
  return (await readCatalog()).pricing.get(modelId) ?? null;
}

async function readCatalog(): Promise<Catalog> {
  if (cache && cache.expiresAt > Date.now()) return cache;
  if (pending) return pending;

  pending = (async () => {
    try {
      const response = await fetch(`${PHALA_BASE_URL}/models?tee=true`, {
        signal: AbortSignal.timeout(10_000),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('Catalog request failed.');
      const catalog = catalogSchema.parse(await response.json());
      const models: Model[] = [];
      const pricing = new Map<string, BillingPricing>();
      for (const model of catalog.data) {
        if (!model.is_tee || !model.input_modalities.includes('text') || !model.output_modalities.includes('text')) continue;
        // Models without a price can't be billed, so they aren't offered.
        const input = nanosPerMillion(model.pricing?.prompt);
        const output = nanosPerMillion(model.pricing?.completion);
        if (input === null || output === null) continue;
        const cachedInput = nanosPerMillion(model.pricing?.input_cache_read);
        pricing.set(model.id, {
          inputUsdNanosPerMillion: input,
          outputUsdNanosPerMillion: output,
          ...(cachedInput !== null ? { cachedInputUsdNanosPerMillion: cachedInput } : {}),
        });
        models.push({
          key: model.id,
          name: model.name?.trim() || model.id,
          company: companies.get(model.id.split('/')[0]) ?? model.id.split('/')[0],
          inputPrice: usdPerMillion(input),
          outputPrice: usdPerMillion(output),
          supportsReasoningEffort: model.supported_parameters.includes('reasoning_effort'),
          reasons: model.supported_parameters.includes('reasoning'),
          acceptsImages: model.input_modalities.includes('image'),
        });
      }
      models.sort((a, b) => a.name.localeCompare(b.name));
      cache = { models, pricing, expiresAt: Date.now() + 60_000 };
      return cache;
    } catch {
      // Never forward provider response bodies or internal errors to the browser.
      throw new Error('Unable to load models. Please retry.');
    } finally {
      pending = undefined;
    }
  })();

  return pending;
}

export function defaultPhalaModel(models: Model[]) {
  const preferred = process.env.PHALA_MODEL?.trim() || 'moonshotai/kimi-k3';
  return models.find(model => model.key === preferred)?.key ?? models[0]?.key ?? '';
}
