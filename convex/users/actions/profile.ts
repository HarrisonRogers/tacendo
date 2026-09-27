import { ConvexError, v } from "convex/values";
import { internal } from "../../_generated/api";
import { action } from "../../_generated/server";
import { eligibleWallet, fetchPrivyProfile } from "../../lib/privy";

// Provisions the caller's user record from their verified Privy profile.
// Takes no arguments: identity and wallet are never client-supplied.
export const sync = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in with your Solana wallet.");

    const fetchedAt = Date.now();
    const profile = await fetchPrivyProfile(identity.subject);
    const status: "active" | "ineligible" | "deleted" | null =
      await ctx.runMutation(internal.users.mutations.profile.upsert, {
        tokenIdentifier: identity.tokenIdentifier,
        privyUserId: identity.subject,
        found: profile.found,
        walletAddress: eligibleWallet(profile),
        fetchedAt,
      });
    if (status === "deleted") {
      throw new ConvexError("This account has been deleted. Sign out and sign in again.");
    }
    if (status !== "active") {
      throw new ConvexError(
        "This account needs exactly one linked Solana wallet. Sign out and sign in again.",
      );
    }
    return null;
  },
});
