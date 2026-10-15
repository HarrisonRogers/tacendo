import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalAction } from "../../_generated/server";
import { fetchCatalog } from "../lib/fetchCatalog";

// Refreshes the stored catalog from the provider (hourly, from crons.ts). A
// failed fetch throws and leaves the last good catalog in place. After a
// first deploy, or to apply a catalog setting change straight away, run:
//   npx convex run models/actions/refresh:run
export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const catalog = await fetchCatalog();
    await ctx.runMutation(internal.models.mutations.catalog.replace, catalog);
    return null;
  },
});
