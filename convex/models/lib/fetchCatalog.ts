import { z } from "zod";
import type { CatalogModel, DecisionModel } from "../schemas/modelsSchema";

// Reads the selected provider's public model catalog and keeps the priced
// text chat models. Needs no API key, and sends nothing about users.

// Free messages use the cheapest few models that answer without reasoning.
const GUEST_MODEL_COUNT = 3;

// Upper bound on models kept, well above either provider's catalog.
export const MAX_CATALOG_MODELS = 500;
export const MAX_DECISION_MODELS = 50;

// Must match readInferenceProvider in apps/web/src/server/inference.server.ts,
// which reads NEAR_AI_ENABLED on the app server; set it the same on both.
function catalogProvider() {
  if (process.env.NEAR_AI_ENABLED?.trim().toLowerCase() === "true") {
    return {
      name: "near" as const,
      baseURL: "https://cloud-api.near.ai/v1",
      defaultModel: process.env.NEAR_AI_MODEL?.trim() || "z-ai/glm-5.3-flash",
    };
  }
  return {
    name: "phala" as const,
    baseURL: "https://inference.phala.com/v1",
    defaultModel: process.env.PHALA_MODEL?.trim() || "moonshotai/kimi-k3",
  };
}

type Provider = ReturnType<typeof catalogProvider>;

// Phala's decimal USD-per-token price, parsed exactly into USD nanos per
// million tokens (price x 10^15), rounded up: "0.00000044" -> 440_000_000n.
// Never goes through Number, so billing has no float error.
function nanosPerMillion(value: string | number | undefined): bigint | null {
  if (value === undefined) return null;
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
  if (!match) return null;
  const [, whole, fraction = "", exponentText = "0"] = match;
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
  ["deepseek", "DeepSeek"], ["google", "Google"], ["meta", "Meta"],
  ["meta-llama", "Meta"], ["moonshotai", "Moonshot AI"], ["nvidia", "NVIDIA"],
  ["openai", "OpenAI"], ["phala", "Phala"], ["qwen", "Qwen (Alibaba)"], ["z-ai", "Z.ai"],
  ["zai-org", "Z.ai"], ["anthropic", "Anthropic"], ["nearai", "NEAR AI"],
  ["x-ai", "xAI"], ["jaredpalmer", "Jared Palmer"], ["typesafe", "TypeSafe"],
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
  currency: z.literal("USD"),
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

async function readNearCatalog(provider: Provider, signal: AbortSignal) {
  const data: z.infer<typeof nearCatalogSchema>["models"] = [];
  for (let offset = 0; ; ) {
    const response = await fetch(`${provider.baseURL}/model/list?limit=100&offset=${offset}`, {
      signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
    const page = nearCatalogSchema.parse(await response.json());
    data.push(...page.models);
    offset += page.models.length;
    if (offset >= page.total) break;
    if (!page.models.length) throw new Error("Incomplete model catalog.");
  }
  return data;
}

async function readEntries(provider: Provider, signal: AbortSignal) {
  if (provider.name === "near") {
    return (await readNearCatalog(provider, signal)).map((model) => {
      const isTee = model.metadata.verifiable && model.metadata.attestationSupported &&
        ["vllm", "chutes"].includes(model.metadata.providerType);
      const privacy: CatalogModel["privacy"] = !isTee
        ? "Incognito"
        : model.metadata.providerType === "chutes" ? "Attested TEE" : "Private TEE";
      return {
        id: model.modelId,
        name: model.metadata.modelDisplayName,
        // Classify privacy for display; NEAR's Incognito routes are allowed.
        is_tee: isTee,
        privacy,
        input_modalities: model.metadata.architecture?.inputModalities ?? [],
        output_modalities: model.metadata.architecture?.outputModalities ?? [],
        supported_parameters: model.metadata.supportedSamplingParameters,
        reasons: model.metadata.supportedFeatures.includes("reasoning"),
        // Exclude embeddings, rerankers and privacy classifiers from chat.
        // External chat models may omit their sampling metadata. Keep all
        // listed chat models, including those currently marked not ready.
        available: model.metadata.providerType === "external" ||
          model.metadata.supportedSamplingParameters.includes("max_tokens"),
        input: nearNanosPerMillion(model.inputCostPerToken),
        output: nearNanosPerMillion(model.outputCostPerToken),
        cachedInput: nearNanosPerMillion(model.cacheReadCostPerToken),
      };
    });
  }
  const response = await fetch(`${provider.baseURL}/models?tee=true`, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
  return catalogSchema.parse(await response.json()).data.map((model) => ({
    ...model,
    privacy: "Private TEE" as const,
    reasons: model.supported_parameters.includes("reasoning"),
    available: true,
    input: nanosPerMillion(model.pricing?.prompt),
    output: nanosPerMillion(model.pricing?.completion),
    cachedInput: nanosPerMillion(model.pricing?.input_cache_read),
  }));
}

function totalPrice(model: CatalogModel) {
  return model.pricing.inputUsdNanosPerMillion + model.pricing.outputUsdNanosPerMillion;
}

// The cheapest models that answer without reasoning, which would spend the
// small free reply limit thinking. GUEST_MODELS (comma-separated model IDs)
// pins the list instead.
function guestModelKeys(models: CatalogModel[]) {
  const pinned = process.env.GUEST_MODELS?.split(",").map((key) => key.trim()).filter(Boolean);
  if (pinned?.length) return new Set(pinned.filter((key) => models.some((model) => model.key === key)));
  return new Set(models
    .filter((model) => !model.reasons)
    .sort((a, b) => {
      const difference = totalPrice(a) - totalPrice(b);
      return difference < 0n ? -1 : difference > 0n ? 1 : 0;
    })
    .slice(0, GUEST_MODEL_COUNT)
    .map((model) => model.key));
}

export async function fetchCatalog() {
  const provider = catalogProvider();
  const entries = await readEntries(provider, AbortSignal.timeout(15_000));
  const models: CatalogModel[] = [];
  const decisionModels: DecisionModel[] = [];
  for (const model of entries) {
    if (!model.available || (provider.name === "phala" && !model.is_tee) ||
      !model.input_modalities.includes("text")) continue;
    // Models without a price can't be billed, so they aren't offered.
    const { input, output, cachedInput } = model;
    if (input === null || output === null) continue;
    const company = companies.get(model.id.split("/")[0].toLowerCase()) ?? model.id.split("/")[0];
    // Only Phala's decision models are offered: /api/decide calls Phala's
    // TEE gateway, as /api/chat does.
    if (model.output_modalities.includes("decisions")) {
      if (provider.name === "phala") {
        decisionModels.push({
          key: model.id,
          name: model.name?.trim() || model.id,
          company,
          privacy: model.privacy,
          pricing: { inputUsdNanosPerMillion: input, outputUsdNanosPerMillion: output },
        });
      }
      continue;
    }
    if (!model.output_modalities.includes("text")) continue;
    const supportsReasoningEffort = model.supported_parameters.includes("reasoning_effort");
    models.push({
      key: model.id,
      name: model.name?.trim() || model.id,
      company,
      privacy: model.privacy,
      pricing: {
        inputUsdNanosPerMillion: input,
        outputUsdNanosPerMillion: output,
        ...(cachedInput !== null ? { cachedInputUsdNanosPerMillion: cachedInput } : {}),
      },
      supportsReasoningEffort,
      reasons: supportsReasoningEffort || model.reasons,
      acceptsImages: model.input_modalities.includes("image"),
      guestAllowed: false,
    });
  }
  // An empty or oversized list is more likely a provider fault than a real
  // catalog, so the last good one is kept instead.
  if (!models.length) throw new Error("The catalog listed no chat models.");
  if (models.length > MAX_CATALOG_MODELS) throw new Error("The catalog listed too many models.");
  if (decisionModels.length > MAX_DECISION_MODELS) throw new Error("The catalog listed too many decision models.");
  const guestKeys = guestModelKeys(models);
  for (const model of models) model.guestAllowed = guestKeys.has(model.key);
  models.sort((a, b) => a.name.localeCompare(b.name));
  decisionModels.sort((a, b) => a.name.localeCompare(b.name));
  const defaultModel = models.find((model) => model.key === provider.defaultModel)?.key ?? models[0].key;
  return { provider: provider.name, defaultModel, models, decisionModels };
}
