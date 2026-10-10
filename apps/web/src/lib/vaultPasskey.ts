// Passkeys used only as a source of key material for chat history, through
// the WebAuthn PRF extension. They aren't a sign-in method: the wallet still
// authenticates the account, and neither the PRF output nor any passkey
// signature is sent to the server. The platform (iCloud Keychain, Google
// Password Manager, a password manager or a security key) syncs or holds the
// passkey, so any device that can use it derives the same secret.
//
// Passkeys are bound to this site's domain. Moving the app to another domain
// leaves existing passkeys unusable; the recovery key still unlocks history.

// Fixed PRF input. The output is already unique to each passkey and never
// leaves the authenticator's secret, so a per-passkey salt adds nothing.
const PRF_INPUT = new TextEncoder().encode('private-ai/vault/passkey/v1');

const NO_PRF =
  'This browser or passkey provider can’t encrypt with passkeys. Try an up-to-date browser with iCloud Keychain, Google Password Manager or a password manager that supports passkeys.';

// Carries a message that's safe to show the user.
export class PasskeyError extends Error {}

export type PasskeySecret = {
  credentialId: ArrayBuffer;
  prfOutput: Uint8Array<ArrayBuffer>;
};

function copyBytes(source: BufferSource) {
  const bytes = new Uint8Array(source.byteLength);
  bytes.set(
    ArrayBuffer.isView(source)
      ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
      : new Uint8Array(source),
  );
  return bytes;
}

// WebAuthn requires a challenge, but nothing verifies these assertions
// server-side; only the PRF output is used.
function unusedChallenge() {
  return crypto.getRandomValues(new Uint8Array(32));
}

async function assertSupported() {
  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) {
    throw new PasskeyError('This browser doesn’t support passkeys.');
  }
  if ('getClientCapabilities' in PublicKeyCredential) {
    const capabilities = await PublicKeyCredential.getClientCapabilities().catch(
      () => undefined,
    );
    if (capabilities?.['extension:prf'] === false) throw new PasskeyError(NO_PRF);
  }
}

function toPasskeyError(error: unknown, action: 'create' | 'get') {
  if (error instanceof PasskeyError) return error;
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return new PasskeyError(
        action === 'create'
          ? 'Passkey creation was cancelled or timed out.'
          : 'No passkey was used. If this device doesn’t have your passkey, use your recovery key.',
      );
    }
    if (error.name === 'InvalidStateError' && action === 'create') {
      return new PasskeyError(
        'This device already has a passkey for your chats. Choose “Not now” and unlock with it next time.',
      );
    }
  }
  // Keeps the original error so an unexpected failure can be reported.
  return new PasskeyError(
    action === 'create' ? 'Unable to create a passkey.' : 'Unable to use your passkey.',
    { cause: error },
  );
}

// Asks for one of the given passkeys and evaluates its PRF.
export async function getPasskeySecret(
  credentialIds: ArrayBuffer[],
): Promise<PasskeySecret> {
  try {
    await assertSupported();
    const credential = (await navigator.credentials.get({
      publicKey: {
        challenge: unusedChallenge(),
        allowCredentials: credentialIds.map((id) => ({ type: 'public-key', id })),
        userVerification: 'required',
        extensions: { prf: { eval: { first: PRF_INPUT } } },
      },
    })) as PublicKeyCredential | null;
    const output = credential?.getClientExtensionResults().prf?.results?.first;
    if (!credential || !output) throw new PasskeyError(NO_PRF);
    return { credentialId: credential.rawId, prfOutput: copyBytes(output) };
  } catch (error) {
    throw toPasskeyError(error, 'get');
  }
}

// Creates a passkey for this account and returns its PRF output. Reusing the
// account ID as the user handle means a retried setup replaces an abandoned
// passkey on the same provider instead of piling up duplicates.
export async function createPasskey(
  userId: string,
  excludeCredentialIds: ArrayBuffer[] = [],
): Promise<PasskeySecret> {
  let credential: PublicKeyCredential | null;
  try {
    await assertSupported();
    credential = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Tacendo' },
        user: {
          id: new TextEncoder().encode(userId),
          name: 'Tacendo chat history',
          displayName: 'Tacendo chat history',
        },
        challenge: unusedChallenge(),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'required',
        },
        excludeCredentials: excludeCredentialIds.map((id) => ({
          type: 'public-key',
          id,
        })),
        extensions: { prf: { eval: { first: PRF_INPUT } } },
      },
    })) as PublicKeyCredential | null;
  } catch (error) {
    throw toPasskeyError(error, 'create');
  }
  if (!credential) throw new PasskeyError('Unable to create a passkey.');

  const prf = credential.getClientExtensionResults().prf;
  const output = prf?.results?.first;
  if (output) {
    return { credentialId: credential.rawId, prfOutput: copyBytes(output) };
  }
  // Some providers only report PRF support at creation and evaluate it on
  // first use, which costs the user a second prompt.
  if (!prf?.enabled) throw new PasskeyError(NO_PRF);
  return getPasskeySecret([credential.rawId]);
}
