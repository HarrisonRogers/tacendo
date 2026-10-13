import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalMutation, mutation, type MutationCtx } from "../../_generated/server";
import { assertValidPricing, costUsdNanos } from "../../billing/lib/cost";
import { assertServerSecret } from "../../billing/lib/serverSecret";
import { billingModelPricing, usageOutcome } from "../../billing/schemas/billingSchema";

// Free messages a visitor gets per day, counted by IP. The browser stops
// after 3; this allows a few visitors behind one address (an office, a mobile
// carrier) while bounding anyone scripting the endpoint.
const MESSAGES_PER_CLIENT_PER_DAY = 6;
// Spend on free messages across every visitor, per UTC day. Override with
// GUEST_DAILY_BUDGET_USD on Convex; "0" turns free messages off.
const DEFAULT_DAILY_BUDGET_USD = "2";
const PRUNE_BATCH_SIZE = 100;

function utcDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

// Decimal dollars, parsed exactly into USD nanos. A malformed value turns
// free messages off rather than allowing unbounded spend.
function dailyBudgetUsdNanos() {
  const raw = process.env.GUEST_DAILY_BUDGET_USD?.trim() || DEFAULT_DAILY_BUDGET_USD;
  const match = /^(\d{1,6})(?:\.(\d{1,9}))?$/.exec(raw);
  if (!match) return 0n;
  const [, dollars, fraction = ""] = match;
  return BigInt(dollars) * 1_000_000_000n + BigInt(fraction.padEnd(9, "0"));
}

async function findBudget(ctx: MutationCtx, day: string) {
  return await ctx.db
    .query("guestBudgets")
    .withIndex("by_day", (q) => q.eq("day", day))
    .unique();
}

async function findQuota(ctx: MutationCtx, day: string, clientHash: string) {
  return await ctx.db
    .query("guestQuotas")
    .withIndex("by_day_and_clientHash", (q) => q.eq("day", day).eq("clientHash", clientHash))
    .unique();
}

// Gives a visitor one free message: counts it against their daily quota and
// holds its worst-case cost against the daily budget. Called by the app
// server with the server secret; browsers never call it.
export const claim = mutation({
  args: {
    serverSecret: v.string(),
    requestId: v.string(),
    clientHash: v.string(),
    pricing: billingModelPricing,
    estimatedInputTokens: v.number(),
    maxOutputTokens: v.number(),
  },
  returns: v.union(
    v.object({ ok: v.literal(true) }),
    v.object({
      ok: v.literal(false),
      reason: v.union(v.literal("clientLimit"), v.literal("budget")),
    }),
  ),
  handler: async (ctx, args) => {
    assertServerSecret(args.serverSecret);
    if (args.requestId.length < 16 || args.requestId.length > 64) {
      throw new ConvexError("Invalid request ID.");
    }
    if (!/^[0-9a-f]{64}$/.test(args.clientHash)) {
      throw new ConvexError("Invalid client.");
    }
    assertValidPricing(args.pricing);
    const existing = await ctx.db
      .query("guestUsage")
      .withIndex("by_requestId", (q) => q.eq("requestId", args.requestId))
      .unique();
    if (existing) throw new ConvexError("Duplicate request ID.");

    const day = utcDay(Date.now());
    const quota = await findQuota(ctx, day, args.clientHash);
    if ((quota?.messages ?? 0) >= MESSAGES_PER_CLIENT_PER_DAY) {
      return { ok: false as const, reason: "clientLimit" as const };
    }

    const reservation = costUsdNanos(args.pricing, {
      inputTokens: args.estimatedInputTokens,
      outputTokens: args.maxOutputTokens,
    });
    const budget = await findBudget(ctx, day);
    const committed = (budget?.reservedUsdNanos ?? 0n) + (budget?.spentUsdNanos ?? 0n);
    if (committed + reservation > dailyBudgetUsdNanos()) {
      return { ok: false as const, reason: "budget" as const };
    }

    if (quota) {
      await ctx.db.patch("guestQuotas", quota._id, { messages: quota.messages + 1 });
    } else {
      await ctx.db.insert("guestQuotas", { day, clientHash: args.clientHash, messages: 1 });
    }
    if (budget) {
      await ctx.db.patch("guestBudgets", budget._id, {
        reservedUsdNanos: budget.reservedUsdNanos + reservation,
      });
    } else {
      await ctx.db.insert("guestBudgets", { day, reservedUsdNanos: reservation, spentUsdNanos: 0n });
    }
    await ctx.db.insert("guestUsage", {
      requestId: args.requestId,
      day,
      clientHash: args.clientHash,
      status: "reserved",
      reservedUsdNanos: reservation,
      pricing: args.pricing,
    });
    return { ok: true as const };
  },
});

// Charges a finished free message against the daily budget, or gives the
// message back when Phala failed before replying. Idempotent: only a
// "reserved" row is settled. A message that's never settled keeps its full
// hold until its day's rows are pruned.
export const settle = mutation({
  args: {
    serverSecret: v.string(),
    requestId: v.string(),
    outcome: usageOutcome,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    assertServerSecret(args.serverSecret);
    const usage = await ctx.db
      .query("guestUsage")
      .withIndex("by_requestId", (q) => q.eq("requestId", args.requestId))
      .unique();
    if (!usage || usage.status !== "reserved") return null;

    const charged = args.outcome.kind === "release" ? 0n : costUsdNanos(usage.pricing, {
      inputTokens: args.outcome.inputTokens,
      cachedInputTokens: args.outcome.kind === "usage" ? args.outcome.cachedInputTokens : undefined,
      outputTokens: args.outcome.outputTokens,
    });
    await ctx.db.patch("guestUsage", usage._id, {
      status: args.outcome.kind === "release" ? "released" : "settled",
    });
    const budget = await findBudget(ctx, usage.day);
    if (budget) {
      const reserved = budget.reservedUsdNanos - usage.reservedUsdNanos;
      await ctx.db.patch("guestBudgets", budget._id, {
        reservedUsdNanos: reserved < 0n ? 0n : reserved,
        spentUsdNanos: budget.spentUsdNanos + charged,
      });
    }
    if (args.outcome.kind === "release") {
      const quota = await findQuota(ctx, usage.day, usage.clientHash);
      if (quota && quota.messages > 0) {
        await ctx.db.patch("guestQuotas", quota._id, { messages: quota.messages - 1 });
      }
    }
    return null;
  },
});

// Deletes every guest row from before yesterday. Runs from crons.ts.
export const prune = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = utcDay(Date.now() - 24 * 60 * 60 * 1000);
    const quotas = await ctx.db
      .query("guestQuotas")
      .withIndex("by_day_and_clientHash", (q) => q.lt("day", cutoff))
      .take(PRUNE_BATCH_SIZE);
    for (const row of quotas) await ctx.db.delete("guestQuotas", row._id);
    const budgets = await ctx.db
      .query("guestBudgets")
      .withIndex("by_day", (q) => q.lt("day", cutoff))
      .take(PRUNE_BATCH_SIZE);
    for (const row of budgets) await ctx.db.delete("guestBudgets", row._id);
    const usage = await ctx.db
      .query("guestUsage")
      .withIndex("by_day", (q) => q.lt("day", cutoff))
      .take(PRUNE_BATCH_SIZE);
    for (const row of usage) await ctx.db.delete("guestUsage", row._id);
    if ([quotas, budgets, usage].some((batch) => batch.length === PRUNE_BATCH_SIZE)) {
      await ctx.scheduler.runAfter(0, internal.guests.mutations.quota.prune, {});
    }
    return null;
  },
});
