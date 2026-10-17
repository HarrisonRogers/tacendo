import { v } from "convex/values";
import type { Doc } from "../../_generated/dataModel";
import { internalMutation } from "../../_generated/server";
import { MAX_CATALOG_MODELS, MAX_DECISION_MODELS } from "../lib/fetchCatalog";
import {
  catalogModel,
  decisionModel,
  inferenceProvider,
  type CatalogModel,
  type DecisionModel,
} from "../schemas/modelsSchema";

function sameModel(row: Doc<"models">, model: CatalogModel) {
  return row.name === model.name &&
    row.company === model.company &&
    row.privacy === model.privacy &&
    row.pricing.inputUsdNanosPerMillion === model.pricing.inputUsdNanosPerMillion &&
    row.pricing.outputUsdNanosPerMillion === model.pricing.outputUsdNanosPerMillion &&
    row.pricing.cachedInputUsdNanosPerMillion === model.pricing.cachedInputUsdNanosPerMillion &&
    row.supportsReasoningEffort === model.supportsReasoningEffort &&
    row.reasons === model.reasons &&
    row.acceptsImages === model.acceptsImages &&
    row.guestAllowed === model.guestAllowed;
}

function sameDecisionModel(row: Doc<"decisionModels">, model: DecisionModel) {
  return row.name === model.name &&
    row.company === model.company &&
    row.privacy === model.privacy &&
    row.pricing.inputUsdNanosPerMillion === model.pricing.inputUsdNanosPerMillion &&
    row.pricing.outputUsdNanosPerMillion === model.pricing.outputUsdNanosPerMillion &&
    row.pricing.cachedInputUsdNanosPerMillion === model.pricing.cachedInputUsdNanosPerMillion;
}

// Replaces the catalog with a freshly fetched one. Only rows that changed are
// written, so an unchanged catalog doesn't rerun every open model list.
export const replace = internalMutation({
  args: {
    provider: inferenceProvider,
    defaultModel: v.string(),
    models: v.array(catalogModel),
    decisionModels: v.array(decisionModel),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const incoming = new Map(args.models.map((model) => [model.key, model]));
    const rows = await ctx.db.query("models").take(MAX_CATALOG_MODELS + 1);
    for (const row of rows) {
      const model = incoming.get(row.key);
      if (!model) {
        await ctx.db.delete("models", row._id);
      } else {
        if (!sameModel(row, model)) await ctx.db.replace("models", row._id, model);
        incoming.delete(row.key);
      }
    }
    for (const model of incoming.values()) await ctx.db.insert("models", model);

    const incomingDecisions = new Map(args.decisionModels.map((model) => [model.key, model]));
    const decisionRows = await ctx.db.query("decisionModels").take(MAX_DECISION_MODELS + 1);
    for (const row of decisionRows) {
      const model = incomingDecisions.get(row.key);
      if (!model) {
        await ctx.db.delete("decisionModels", row._id);
      } else {
        if (!sameDecisionModel(row, model)) await ctx.db.replace("decisionModels", row._id, model);
        incomingDecisions.delete(row.key);
      }
    }
    for (const model of incomingDecisions.values()) await ctx.db.insert("decisionModels", model);

    const catalog = await ctx.db.query("modelCatalogs").first();
    const fields = { provider: args.provider, defaultModel: args.defaultModel };
    if (!catalog) {
      await ctx.db.insert("modelCatalogs", fields);
    } else if (catalog.provider !== fields.provider || catalog.defaultModel !== fields.defaultModel) {
      await ctx.db.replace("modelCatalogs", catalog._id, fields);
    }
    return null;
  },
});
