import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";

export const MAX_PASSKEYS = 10;

// WebAuthn caps credential IDs at 1,023 bytes.
export function assertCredentialId(credentialId: ArrayBuffer) {
  if (credentialId.byteLength < 1 || credentialId.byteLength > 1023) {
    throw new ConvexError("Invalid passkey.");
  }
}

export async function listPasskeys(
  ctx: QueryCtx | MutationCtx,
  ownerId: Id<"users">,
) {
  return await ctx.db
    .query("vaultPasskeys")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .take(MAX_PASSKEYS);
}
