import { v } from "convex/values";
import { query } from "../../_generated/server";
import { requireActiveUser } from "../../lib/access";
import { encryptedBlob, passwordKdf } from "../schemas/vaultsSchema";

// The caller's wrapped keys. Useless without their password or recovery key.
export const get = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      version: v.number(),
      kdf: passwordKdf,
      passwordWrappedKey: encryptedBlob,
      recoveryWrappedKey: encryptedBlob,
    }),
  ),
  handler: async (ctx) => {
    const user = await requireActiveUser(ctx);
    const vault = await ctx.db
      .query("userVaults")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id))
      .unique();
    if (!vault) return null;
    return {
      version: vault.version,
      kdf: vault.kdf,
      passwordWrappedKey: vault.passwordWrappedKey,
      recoveryWrappedKey: vault.recoveryWrappedKey,
    };
  },
});
