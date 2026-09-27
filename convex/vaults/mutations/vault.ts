import { ConvexError, v, type Infer } from "convex/values";
import { mutation, type MutationCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { requireActiveUser } from "../../lib/access";
import { assertWrappedKey } from "../../lib/ciphertext";
import { encryptedBlob, passwordKdf } from "../schemas/vaultsSchema";

// Keep in sync with src/lib/vaultCrypto.ts.
const MIN_KDF_ITERATIONS = 600_000;
const MAX_KDF_ITERATIONS = 10_000_000;

function assertKdf(kdf: Infer<typeof passwordKdf>) {
  if (
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_KDF_ITERATIONS ||
    kdf.iterations > MAX_KDF_ITERATIONS ||
    kdf.salt.byteLength < 16 ||
    kdf.salt.byteLength > 64
  ) {
    throw new ConvexError("Invalid key settings.");
  }
}

async function findVault(ctx: MutationCtx, ownerId: Id<"users">) {
  return await ctx.db
    .query("userVaults")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .unique();
}

// First-time setup. Mutations are serializable, so if two devices race only
// one vault is created and the other gets an error instead of replacing it.
export const create = mutation({
  args: {
    kdf: passwordKdf,
    passwordWrappedKey: encryptedBlob,
    recoveryWrappedKey: encryptedBlob,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    assertKdf(args.kdf);
    assertWrappedKey(args.passwordWrappedKey);
    assertWrappedKey(args.recoveryWrappedKey);
    if (await findVault(ctx, user._id)) {
      throw new ConvexError(
        "Encrypted history was already set up, possibly on another device. Unlock it with that encryption password.",
      );
    }
    await ctx.db.insert("userVaults", {
      ownerId: user._id,
      version: 1,
      ...args,
      updatedAt: Date.now(),
    });
    return null;
  },
});

// Replaces only the password-wrapped copy of the existing master key. The
// recovery-wrapped copy is never writable, so history stays recoverable.
export const setPassword = mutation({
  args: {
    expectedVersion: v.number(),
    kdf: passwordKdf,
    passwordWrappedKey: encryptedBlob,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    assertKdf(args.kdf);
    assertWrappedKey(args.passwordWrappedKey);
    const vault = await findVault(ctx, user._id);
    if (!vault) throw new ConvexError("Encrypted history isn’t set up yet.");
    if (vault.version !== args.expectedVersion) {
      throw new ConvexError(
        "Your encryption password was changed on another device. Reload and try again.",
      );
    }
    await ctx.db.patch("userVaults", vault._id, {
      version: vault.version + 1,
      kdf: args.kdf,
      passwordWrappedKey: args.passwordWrappedKey,
      updatedAt: Date.now(),
    });
    return null;
  },
});
