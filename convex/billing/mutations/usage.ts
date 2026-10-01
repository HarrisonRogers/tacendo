import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { adjustAccount, findAccount } from "../lib/accounts";
import { assertValidPricing, costUsdNanos } from "../lib/cost";
import { assertServerSecret } from "../lib/serverSecret";
import { billingModelPricing } from "../schemas/billingSchema";

// Chat replies time out after 2 minutes, so anything older never settles.
const STALE_RESERVATION_MS = 10 * 60 * 1000;
const SWEEP_BATCH_SIZE = 100;
// Closed rows are only a per-request audit trail (balances already include
// them), so they are kept no longer than needed to answer billing questions.
const USAGE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

const usageOutcome = v.union(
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

// Holds the worst-case cost of a request before Phala is called. Called by
// the app server with the user's token and the server secret.
export const reserve = mutation({
  args: {
    serverSecret: v.string(),
    requestId: v.string(),
    modelId: v.string(),
    pricing: billingModelPricing,
    estimatedInputTokens: v.number(),
    maxOutputTokens: v.number(),
  },
  returns: v.union(
    v.object({ ok: v.literal(true) }),
    v.object({ ok: v.literal(false), reason: v.literal("insufficientCredit") }),
  ),
  handler: async (ctx, args) => {
    assertServerSecret(args.serverSecret);
    const user = await requireActiveUser(ctx);
    if (args.requestId.length < 16 || args.requestId.length > 64) {
      throw new ConvexError("Invalid request ID.");
    }
    assertValidPricing(args.pricing);
    const existing = await ctx.db
      .query("billingUsage")
      .withIndex("by_requestId", (q) => q.eq("requestId", args.requestId))
      .unique();
    if (existing) throw new ConvexError("Duplicate request ID.");

    const reservation = costUsdNanos(args.pricing, {
      inputTokens: args.estimatedInputTokens,
      outputTokens: args.maxOutputTokens,
    });
    const account = await findAccount(ctx, user._id);
    const available = account
      ? account.balanceUsdNanos - account.reservedUsdNanos
      : 0n;
    if (available <= 0n || available < reservation) {
      return { ok: false as const, reason: "insufficientCredit" as const };
    }

    const now = Date.now();
    await ctx.db.insert("billingUsage", {
      ownerId: user._id,
      requestId: args.requestId,
      modelId: args.modelId,
      status: "reserved",
      reservedUsdNanos: reservation,
      pricing: args.pricing,
      updatedAt: now,
    });
    await adjustAccount(ctx, user._id, { reserved: reservation });
    return { ok: true as const };
  },
});

// Charges a finished request and releases its hold. Idempotent: only a
// "reserved" row is settled. Needs no user token, which may expire mid-reply.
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
      .query("billingUsage")
      .withIndex("by_requestId", (q) => q.eq("requestId", args.requestId))
      .unique();
    if (!usage || usage.status !== "reserved") return null;

    if (args.outcome.kind === "release") {
      await closeUsage(ctx, usage, { status: "released" });
      return null;
    }
    const tokens = {
      inputTokens: args.outcome.inputTokens,
      cachedInputTokens:
        args.outcome.kind === "usage" ? args.outcome.cachedInputTokens : undefined,
      outputTokens: args.outcome.outputTokens,
    };
    await closeUsage(ctx, usage, {
      status: "settled",
      ...tokens,
      chargedUsdNanos: costUsdNanos(usage.pricing, tokens),
      chargeBasis: args.outcome.kind,
    });
    return null;
  },
});

// Charges the full reservation for requests whose server never settled them
// (crash or lost connection). Runs from crons.ts.
export const sweepStale = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - STALE_RESERVATION_MS;
    const stale = await ctx.db
      .query("billingUsage")
      .withIndex("by_status_and_updatedAt", (q) =>
        q.eq("status", "reserved").lt("updatedAt", cutoff),
      )
      .take(SWEEP_BATCH_SIZE);
    for (const usage of stale) {
      await closeUsage(ctx, usage, {
        status: "settled",
        chargedUsdNanos: usage.reservedUsdNanos,
        chargeBasis: "reservation",
      });
    }
    if (stale.length === SWEEP_BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, internal.billing.mutations.usage.sweepStale, {});
    }
    return null;
  },
});

// Deletes settled and released rows older than the retention window. Runs
// from crons.ts.
export const pruneClosed = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - USAGE_RETENTION_MS;
    let more = false;
    for (const status of ["settled", "released"] as const) {
      const closed = await ctx.db
        .query("billingUsage")
        .withIndex("by_status_and_updatedAt", (q) =>
          q.eq("status", status).lt("updatedAt", cutoff),
        )
        .take(SWEEP_BATCH_SIZE);
      for (const usage of closed) {
        await ctx.db.delete("billingUsage", usage._id);
      }
      more ||= closed.length === SWEEP_BATCH_SIZE;
    }
    if (more) {
      await ctx.scheduler.runAfter(0, internal.billing.mutations.usage.pruneClosed, {});
    }
    return null;
  },
});

async function closeUsage(
  ctx: MutationCtx,
  usage: Doc<"billingUsage">,
  result: Pick<
    Doc<"billingUsage">,
    "inputTokens" | "cachedInputTokens" | "outputTokens" | "chargedUsdNanos" | "chargeBasis"
  > & { status: "settled" | "released" },
) {
  const now = Date.now();
  await ctx.db.patch("billingUsage", usage._id, {
    ...result,
    settledAt: now,
    updatedAt: now,
  });
  await adjustAccount(ctx, usage.ownerId, {
    balance: -(result.chargedUsdNanos ?? 0n),
    reserved: -usage.reservedUsdNanos,
  });
}
