import { v } from "convex/values";
import { query, type QueryCtx } from "../../_generated/server";
import { assertServerSecret } from "../../billing/lib/serverSecret";
import { MAX_CATALOG_MODELS } from "../lib/fetchCatalog";
import { catalogModel, inferenceProvider } from "../schemas/modelsSchema";

// Display prices, in USD per million tokens. Billing uses the exact pricing.
const pricedModel = catalogModel.extend({
  inputPrice: v.number(),
  outputPrice: v.number(),
});

const listedModel = pricedModel.omit("pricing");

function usdPerMillion(nanos: bigint) {
  return Number(nanos) / 1e9;
}

// Null until the first refresh has stored a catalog.
async function readCatalog(ctx: QueryCtx) {
  const catalog = await ctx.db.query("modelCatalogs").first();
  if (!catalog) return null;
  const rows = await ctx.db.query("models").take(MAX_CATALOG_MODELS);
  const models = rows
    .map(({ _id, _creationTime, ...model }) => ({
      ...model,
      inputPrice: usdPerMillion(model.pricing.inputUsdNanosPerMillion),
      outputPrice: usdPerMillion(model.pricing.outputUsdNanosPerMillion),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { provider: catalog.provider, defaultModel: catalog.defaultModel, models };
}

// The model list for the composer and settings. Public, and the same for
// every caller (it never reads auth), so one cached result serves everyone.
export const list = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({ defaultModel: v.string(), models: v.array(listedModel) }),
  ),
  handler: async (ctx) => {
    const catalog = await readCatalog(ctx);
    if (!catalog) return null;
    return {
      defaultModel: catalog.defaultModel,
      models: catalog.models.map(({ pricing: _pricing, ...model }) => model),
    };
  },
});

// The catalog with billing prices, for the app server's chat checks and
// metering (apps/web/src/server/models.server.ts).
export const withPricing = query({
  args: { serverSecret: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      provider: inferenceProvider,
      defaultModel: v.string(),
      models: v.array(pricedModel),
    }),
  ),
  handler: async (ctx, args) => {
    assertServerSecret(args.serverSecret);
    return await readCatalog(ctx);
  },
});
