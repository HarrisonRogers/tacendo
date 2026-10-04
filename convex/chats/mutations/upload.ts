import { v } from "convex/values";
import { mutation } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";

// A one-time URL for uploading one encrypted attachment. The upload is
// claimed by saving it with its message; see saveMessage in ./save.ts.
export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireActiveUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});
