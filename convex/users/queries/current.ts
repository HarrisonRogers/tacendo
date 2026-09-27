import { v } from "convex/values";
import { query } from "../../_generated/server";
import { getCurrentUser } from "../../lib/access";
import { userStatus } from "../schemas/usersSchema";

export const get = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      walletAddress: v.string(),
      status: userStatus,
      defaultModel: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      walletAddress: user.walletAddress,
      status: user.status,
      defaultModel: user.defaultModel ?? null,
    };
  },
});
