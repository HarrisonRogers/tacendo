import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { convexAuth } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { SOLANA_PROVIDER, verifySignIn } from "./users/lib/solanaSignIn";

// Convex Auth must live at convex/auth.ts: its clients call "auth:signIn".
// Wallet sign-in is the only method. Sessions last 30 days (the library
// default). Access tokens are signed with JWT_PRIVATE_KEY and verified against
// the JWKS this deployment serves (see http.ts).
//
// Access tokens last 7 days rather than the default hour, so reopening the app
// within a week reuses the stored token instead of having it rejected and
// refreshed first. The refresh token sits beside it in localStorage and grants
// 30 days anyway, so this adds little exposure. Signing out still ends access
// at once: getCurrentUser (convex/lib/access.ts) rejects tokens whose session
// is gone.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  jwt: { durationMs: 7 * 24 * 60 * 60 * 1000 },
  providers: [
    ConvexCredentials({
      id: SOLANA_PROVIDER,
      // Credentials: { address, challenge, signature } from the client, after
      // the wallet signs the message from users/actions/signIn:challenge.
      authorize: async (credentials, ctx): Promise<{ userId: Id<"users"> }> => {
        const verified = await verifySignIn(credentials);
        const userId: Id<"users"> = await ctx.runMutation(
          internal.users.mutations.signIn.completeSignIn,
          verified,
        );
        return { userId };
      },
    }),
  ],
});
