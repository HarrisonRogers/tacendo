import { getAuthSessionId, getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// Resolves the caller from the verified token, never from arguments. Access
// tokens outlive sign-out (see convex/auth.ts), so the token's session must
// still exist too. Its expiry isn't compared here: queries mustn't read the
// clock, and the token's own expiry already bounds it.
export async function getCurrentUser(ctx: QueryCtx | MutationCtx) {
  const [userId, sessionId] = await Promise.all([getAuthUserId(ctx), getAuthSessionId(ctx)]);
  if (!userId || !sessionId) return null;
  const session = await ctx.db.get("authSessions", sessionId);
  if (!session || session.userId !== userId) return null;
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
