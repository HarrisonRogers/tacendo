import { ConvexError, v } from 'convex/values';
import { mutation, type MutationCtx } from '../../_generated/server';
import type { Id } from '../../_generated/dataModel';
import { requireActiveUser } from '../../lib/access';
import { assertWrappedKey, sameBytes } from '../../lib/ciphertext';
import {
  assertCredentialId,
  listPasskeys,
  MAX_PASSKEYS,
} from '../lib/passkeys';
import { encryptedBlob, vaultPasskey } from '../schemas/vaultsSchema';

async function findVault(ctx: MutationCtx, ownerId: Id<'users'>) {
  return await ctx.db
    .query('userVaults')
    .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
    .unique();
}

// First-time setup. Mutations are serializable, so if two devices race only
// one vault is created and the other gets an error instead of replacing it.
export const create = mutation({
  args: {
    recoveryWrappedKey: encryptedBlob,
    passkey: vaultPasskey,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    assertWrappedKey(args.recoveryWrappedKey);
    assertCredentialId(args.passkey.credentialId);
    assertWrappedKey(args.passkey.wrappedKey);
    if (await findVault(ctx, user._id)) {
      throw new ConvexError(
        'Encrypted history was already set up, possibly on another device. Unlock it with that passkey.',
      );
    }
    await ctx.db.insert('userVaults', {
      ownerId: user._id,
      recoveryWrappedKey: args.recoveryWrappedKey,
    });
    await ctx.db.insert('vaultPasskeys', { ownerId: user._id, ...args.passkey });
    return null;
  },
});

// Adds another passkey's copy of the existing master key, for a device whose
// passkey provider doesn't have the others. Existing copies and the recovery
// key are never replaced, so an extra entry can't lock anyone out.
export const addPasskey = mutation({
  args: vaultPasskey.fields,
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireActiveUser(ctx);
    assertCredentialId(args.credentialId);
    assertWrappedKey(args.wrappedKey);
    if (!(await findVault(ctx, user._id))) {
      throw new ConvexError('Encrypted history isn’t set up yet.');
    }
    const passkeys = await listPasskeys(ctx, user._id);
    if (passkeys.some((p) => sameBytes(p.credentialId, args.credentialId))) {
      throw new ConvexError('This passkey is already added.');
    }
    if (passkeys.length >= MAX_PASSKEYS) {
      throw new ConvexError(
        `You can add up to ${MAX_PASSKEYS} passkeys. Unlock with an existing one instead.`,
      );
    }
    await ctx.db.insert('vaultPasskeys', { ownerId: user._id, ...args });
    return null;
  },
});
