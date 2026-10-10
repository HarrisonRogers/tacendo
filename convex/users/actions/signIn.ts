import { v } from "convex/values";
import { action } from "../../_generated/server";
import { createChallenge } from "../lib/solanaSignIn";

// Step one of wallet sign-in: the message for the wallet to sign and the
// challenge to send back with its signature to signIn("solana", ...).
// Writes nothing, so it's safe to call before the caller is signed in.
export const challenge = action({
  args: { address: v.string() },
  returns: v.object({ message: v.string(), challenge: v.string() }),
  handler: async (_ctx, args) => {
    return await createChallenge(args.address.trim());
  },
});
