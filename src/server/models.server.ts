import '@tanstack/react-start/server-only';
import { z } from 'zod';

export const PHALA_BASE_URL = 'https://inference.phala.com/v1';

const priceSchema = z.union([z.string(), z.number()]).transform(value => {
  const price = typeof value === 'string' && !value.trim() ? NaN : Number(value);
  const perMillion = price * 1_000_000;
  return Number.isFinite(perMillion) && perMillion >= 0 ? perMillion : null;
}).catch(null);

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
    pricing: z.object({ prompt: priceSchema, completion: priceSchema }).nullish().catch(null),
  })),
});

type Model = {
  key: string;
  name: string;
  company: string;
  inputPrice: number | null;
  outputPrice: number | null;
  supportsReasoningEffort: boolean;
};
let cache: { models: Model[]; expiresAt: number } | undefined;
let pending: Promise<Model[]> | undefined;

export async function readPhalaModels(): Promise<Model[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.models;
  if (pending) return pending;

  pending = (async () => {
    try {
      const response = await fetch(`${PHALA_BASE_URL}/models?tee=true`, {
        signal: AbortSignal.timeout(10_000),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('Catalog request failed.');
      const catalog = catalogSchema.parse(await response.json());
      const models = catalog.data
        .filter(model => model.is_tee && model.input_modalities.includes('text') && model.output_modalities.includes('text'))
        .map(model => ({
          key: model.id,
          name: model.name?.trim() || model.id,
          company: companies.get(model.id.split('/')[0]) ?? model.id.split('/')[0],
          inputPrice: model.pricing?.prompt ?? null,
          outputPrice: model.pricing?.completion ?? null,
          supportsReasoningEffort: model.supported_parameters.includes('reasoning_effort'),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      cache = { models, expiresAt: Date.now() + 60_000 };
      return models;
    } catch {
      // Never forward provider response bodies or internal errors to the browser.
      throw new Error('Unable to load Phala models. Please retry.');
    } finally {
      pending = undefined;
    }
  })();

  return pending;
}

export function defaultPhalaModel(models: Model[]) {
  const preferred = process.env.PHALA_MODEL?.trim() || 'meta/muse-glimmer-30b';
  return models.find(model => model.key === preferred)?.key ?? models[0]?.key ?? '';
}
