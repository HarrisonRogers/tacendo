import { ConvexError, type Infer } from "convex/values";
import type { billingModelPricing } from "../schemas/billingSchema";

type Pricing = Infer<typeof billingModelPricing>;

const TOKENS_PER_MILLION = 1_000_000n;

function ceilDiv(value: bigint, divisor: bigint) {
  return (value + divisor - 1n) / divisor;
}

export function tokenCount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ConvexError("Invalid token count.");
  }
  return BigInt(value);
}

// Cost of a request in USD nanos, rounded up. Cached tokens are a subset of
// inputTokens and get the cached rate only when the model has one.
export function costUsdNanos(
  pricing: Pricing,
  usage: { inputTokens: number; cachedInputTokens?: number; outputTokens: number },
) {
  const input = tokenCount(usage.inputTokens);
  const cachedRate = pricing.cachedInputUsdNanosPerMillion;
  const cached =
    cachedRate === undefined
      ? 0n
      : tokenCount(Math.min(usage.cachedInputTokens ?? 0, usage.inputTokens));
  const total =
    (input - cached) * pricing.inputUsdNanosPerMillion +
    cached * (cachedRate ?? 0n) +
    tokenCount(usage.outputTokens) * pricing.outputUsdNanosPerMillion;
  return ceilDiv(total, TOKENS_PER_MILLION);
}
