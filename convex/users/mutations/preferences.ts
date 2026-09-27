import { ConvexError, v } from "convex/values";
import { mutation } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { defaultModelForm } from "../lib/modelPreference";

// Saves the caller's default model; an empty model clears it.
export const setDefaultModel = mutation({
  args: { model: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    const parsed = defaultModelForm.safeParse(args);
    if (!parsed.success) throw new ConvexError("Choose a model from the list.");
    await ctx.db.patch("users", user._id, {
      defaultModel: parsed.data.model || undefined,
    });
    return null;
  },
});
