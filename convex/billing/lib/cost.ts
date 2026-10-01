import { ConvexError, type Infer } from "convex/values";
import type { billingModelPricing } from "../schemas/billingSchema";

type Pricing = Infer<typeof billingModelPricing>;

const TOKENS_PER_MILLION = 1_000_000n;

// Far above any model's context window; anything larger is a caller bug.
const MAX_TOKENS_PER_REQUEST = 10_000_000;

function ceilDiv(value: bigint, divisor: bigint) {
  return (value + divisor - 1n) / divisor;
}

export function tokenCount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_TOKENS_PER_REQUEST) {
    throw new ConvexError("Invalid token count.");
  }
  return BigInt(value);
}

// A negative price would turn a charge into a credit, so prices are checked
// even though only the app server can send them.
export function assertValidPricing(pricing: Pricing) {
  const prices = [
    pricing.inputUsdNanosPerMillion,
    pricing.outputUsdNanosPerMillion,
    pricing.cachedInputUsdNanosPerMillion ?? 0n,
  ];
  if (prices.some((price) => price < 0n)) {
    throw new ConvexError("Invalid model pricing.");
  }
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
