import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// Resolves the caller from the verified token, never from arguments.
export async function getCurrentUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  return await ctx.db.get("users", userId);
}

// Use in every protected query and mutation.
export async function requireActiveUser(ctx: QueryCtx | MutationCtx) {
  const user = await getCurrentUser(ctx);
  if (!user || user.status !== "active") {
    throw new ConvexError("Sign in with your Solana wallet to continue.");
  }
  return user;
}
