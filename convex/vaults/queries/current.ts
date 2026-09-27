import { v } from "convex/values";
import { query } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { listPasskeys } from "../lib/passkeys";
import { encryptedBlob, vaultPasskey } from "../schemas/vaultsSchema";

// The caller's wrapped keys. Useless without one of their passkeys or their
// recovery key.
export const get = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      recoveryWrappedKey: encryptedBlob,
      passkeys: v.array(vaultPasskey),
    }),
  ),
  handler: async (ctx) => {
    const user = await requireActiveUser(ctx);
    const vault = await ctx.db
      .query("userVaults")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id))
      .unique();
    if (!vault) return null;
    const passkeys = await listPasskeys(ctx, user._id);
    return {
      recoveryWrappedKey: vault.recoveryWrappedKey,
      passkeys: passkeys.map(({ credentialId, wrappedKey }) => ({
        credentialId,
        wrappedKey,
      })),
    };
  },
});
