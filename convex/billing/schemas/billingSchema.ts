import { defineTable } from "convex/server";
import { v } from "convex/values";

// Every credit amount is an integer count of billionths of a US dollar:
// $25 = 25_000_000_000n. Never convert to a float for arithmetic.
export const usdNanos = v.int64();

// Accepted stablecoins. Both use 6 decimals on every supported network.
export const billingAsset = v.union(v.literal("USDC"), v.literal("USDT"));

// CAIP-2 network IDs. The verifier must allowlist each (network, asset)
// token address. Testnets are accepted only when BILLING_NETWORK_MODE=testnet,
// and payments keep their network so test credit is always identifiable.
export const billingNetwork = v.union(
  v.literal("solana:mainnet"),
  v.literal("solana:devnet"),
);

export const paymentStatus = v.union(
  // Transaction submitted; waiting for it to finalize.
  v.literal("pending"),
  v.literal("credited"),
  v.literal("failed"),
);

export const paymentFailureReason = v.union(
  // Never finalized within the verification window.
  v.literal("notFound"),
  // Finalized, but no accepted-token transfer from the payer to the treasury.
  v.literal("invalidTransfer"),
);

export const usageStatus = v.union(
  // Credits held while the reply streams. Rows left here by a crashed
  // request are charged their full reservation by a cron.
  v.literal("reserved"),
  v.literal("settled"),
  // Phala failed before generating any tokens; nothing was charged.
  v.literal("released"),
);

// What a settled charge was based on, so estimates can be reconciled later.
export const chargeBasis = v.union(
  v.literal("usage"),
  v.literal("estimate"),
  v.literal("reservation"),
);

// Phala's per-token decimal prices, parsed exactly (never through Number)
// into nanos per million tokens: "0.00000044" -> 440_000_000n.
export const billingModelPricing = v.object({
  inputUsdNanosPerMillion: usdNanos,
  outputUsdNanosPerMillion: usdNanos,
  // Only set when the catalog lists an input_cache_read price.
  cachedInputUsdNanosPerMillion: v.optional(usdNanos),
});

// How a chat request ended, as the app server reports it when settling.
export const usageOutcome = v.union(
  // Phala reported token usage.
  v.object({
    kind: v.literal("usage"),
    inputTokens: v.number(),
    cachedInputTokens: v.optional(v.number()),
    outputTokens: v.number(),
  }),
  // The reply was aborted or dropped; tokens are estimated from its length.
  v.object({
    kind: v.literal("estimate"),
    inputTokens: v.number(),
    outputTokens: v.number(),
  }),
  // Phala failed before generating anything.
  v.object({ kind: v.literal("release") }),
);

export function billingSchema() {
  return {
    // One per user. Only billing mutations write it, in the same transaction
    // as the payment or usage row that changes it.
    // Spendable credit = balanceUsdNanos - reservedUsdNanos.
    billingAccounts: defineTable({
      ownerId: v.id("users"),
      // Unspent credit, including any amount currently reserved.
      balanceUsdNanos: usdNanos,
      // Sum of reservedUsdNanos across this owner's "reserved" usage rows.
      reservedUsdNanos: usdNanos,
      // Balance right after the latest credited payment: the full mark of the
      // usage bar. Unset until the first payment.
      topUpBalanceUsdNanos: v.optional(usdNanos),
      updatedAt: v.number(),
    }).index("by_ownerId", ["ownerId"]),

    // One per submitted transaction. (network, transactionId) is the replay
    // guard: credit the sum of qualifying transfers in a transaction once.
    // Convex indexes do not enforce uniqueness; the submitting mutation must
    // check by_network_and_transactionId.
    billingPayments: defineTable({
      ownerId: v.id("users"),
      status: paymentStatus,
      network: billingNetwork,
      asset: billingAsset,
      // Solana signature (base58, case preserved).
      transactionId: v.string(),
      // The wallet the owner signs in with, checked at submission. Only
      // transfers from this address count; this is what ties the payment to
      // the user.
      payerAddress: v.string(),
      // Treasury address for this network at submission, kept for audit if
      // rotated.
      recipientAddress: v.string(),
      // Bounds the scheduled verification retries.
      verifyAttempts: v.number(),

      // Set when credited. Token base units (6 decimals): 25 USDC = 25_000_000n.
      amountBaseUnits: v.optional(v.int64()),
      // Credit granted. Kept separate from the amount so bonuses or fees
      // need no migration.
      creditUsdNanos: v.optional(usdNanos),
      creditedAt: v.optional(v.number()),

      failureReason: v.optional(paymentFailureReason),
      updatedAt: v.number(),
    })
      .index("by_network_and_transactionId", ["network", "transactionId"])
      // Newest-first payment history across statuses.
      .index("by_ownerId", ["ownerId"])
      // Caps how many payments an owner can have pending at once.
      .index("by_ownerId_and_status", ["ownerId", "status"]),

    // One per chat request. Billing metadata only: never store prompts,
    // replies, chat IDs or provider response bodies here. Closed rows are
    // deleted after a retention window by a cron.
    billingUsage: defineTable({
      ownerId: v.id("users"),
      // Server-generated per request; makes settling idempotent.
      requestId: v.string(),
      modelId: v.string(),
      status: usageStatus,
      // Worst-case cost held at the start of the request.
      reservedUsdNanos: usdNanos,
      // Prices at the start of the request; the catalog may change mid-stream.
      pricing: billingModelPricing,

      // Filled at settlement. cachedInputTokens is a subset of inputTokens and
      // is billed at the cached rate only when Phala reports it.
      inputTokens: v.optional(v.number()),
      cachedInputTokens: v.optional(v.number()),
      outputTokens: v.optional(v.number()),
      chargedUsdNanos: v.optional(usdNanos),
      chargeBasis: v.optional(chargeBasis),
      settledAt: v.optional(v.number()),

      updatedAt: v.number(),
    })
      .index("by_requestId", ["requestId"])
      .index("by_ownerId", ["ownerId"])
      .index("by_status_and_updatedAt", ["status", "updatedAt"]),
  };
}
