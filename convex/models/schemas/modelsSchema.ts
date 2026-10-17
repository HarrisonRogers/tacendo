import { defineTable } from "convex/server";
import { v, type Infer } from "convex/values";
import { billingModelPricing } from "../../billing/schemas/billingSchema";

export const inferenceProvider = v.union(v.literal("phala"), v.literal("near"));

export const modelPrivacy = v.union(
  v.literal("Private TEE"),
  v.literal("Attested TEE"),
  v.literal("Incognito"),
);

// A chat model the app offers, as read from the provider's public catalog.
export const catalogModel = v.object({
  key: v.string(),
  name: v.string(),
  company: v.string(),
  privacy: modelPrivacy,
  pricing: billingModelPricing,
  // Advertises reasoning_effort, so Low/Medium/High can be chosen.
  supportsReasoningEffort: v.boolean(),
  // Thinks before answering, so replies can take much longer to finish.
  reasons: v.boolean(),
  // Reads attached images. Text files work with every model.
  acceptsImages: v.boolean(),
  // Offered for free messages to visitors who haven't connected a wallet.
  guestAllowed: v.boolean(),
});

export type CatalogModel = Infer<typeof catalogModel>;

// A decision model, offered on the Decide page rather than in chat. It answers
// one typed question (yes/no, pick one, or rate on a scale) with
// probabilities instead of text, through the provider's System One endpoint.
export const decisionModel = v.object({
  key: v.string(),
  name: v.string(),
  company: v.string(),
  privacy: modelPrivacy,
  pricing: billingModelPricing,
});

export type DecisionModel = Infer<typeof decisionModel>;

export function modelsSchema() {
  return {
    // The selected provider's chat models, refreshed by a cron
    // (models.actions.refresh) so browsers never call the provider.
    models: defineTable(catalogModel).index("by_key", ["key"]),

    // The provider's decision models, refreshed with the chat models.
    decisionModels: defineTable(decisionModel).index("by_key", ["key"]),

    // One row: the provider the models came from and the app default model.
    // Replaced together with the models.
    modelCatalogs: defineTable({
      provider: inferenceProvider,
      defaultModel: v.string(),
    }),
  };
}
