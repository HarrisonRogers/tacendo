import { defineTable } from "convex/server";
import { v } from "convex/values";
import { billingModelPricing, usdNanos, usageStatus } from "../../billing/schemas/billingSchema";

// Free messages for visitors who haven't connected a wallet yet. A visitor is
// counted by a keyed hash of their IP address that changes every UTC day, so
// rows can't be linked across days, or back to an address without the app
// server's secret. Every row is deleted within two days by a cron. Never
// store IP addresses, prompts, replies or chat IDs here.

// UTC date, YYYY-MM-DD.
export const guestDay = v.string();

export function guestsSchema() {
  return {
    // Free messages each visitor has been given today.
    guestQuotas: defineTable({
      day: guestDay,
      // HMAC-SHA256 of the IP address (or its /64 for IPv6) and the day.
      clientHash: v.string(),
      messages: v.number(),
    }).index("by_day_and_clientHash", ["day", "clientHash"]),

    // What free messages cost today across every visitor, held against the
    // daily budget. One per day.
    guestBudgets: defineTable({
      day: guestDay,
      // Worst-case cost of free messages still replying, or never settled.
      reservedUsdNanos: usdNanos,
      spentUsdNanos: usdNanos,
    }).index("by_day", ["day"]),

    // One per free message, so settling is idempotent and charged at the
    // prices the request started with.
    guestUsage: defineTable({
      // Server-generated per request.
      requestId: v.string(),
      day: guestDay,
      clientHash: v.string(),
      status: usageStatus,
      reservedUsdNanos: usdNanos,
      pricing: billingModelPricing,
    })
      .index("by_requestId", ["requestId"])
      .index("by_day", ["day"]),
  };
}
