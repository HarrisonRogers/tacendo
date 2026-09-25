import '@tanstack/react-start/server-only';
import { createRemoteJWKSet, jwtVerify } from 'jose';

let jwks: { appId: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function privyAppId() {
  return (process.env.PRIVY_APP_ID ?? process.env.VITE_PRIVY_APP_ID)?.trim();
}

export type SessionResult =
  | { ok: true; privyUserId: string }
  | { ok: false; status: 401 | 503; message: string };

// Verifies the Privy access token (ES256, issued by privy.io for this app).
// Never log the token or its claims.
export async function verifyPrivySession(request: Request): Promise<SessionResult> {
  const appId = privyAppId();
  if (!appId) {
    return { ok: false, status: 503, message: 'Sign-in is not configured on the server. Add PRIVY_APP_ID.' };
  }

  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return { ok: false, status: 401, message: 'Sign in with your Solana wallet to chat.' };
  }

  if (jwks?.appId !== appId) {
    jwks = {
      appId,
      keys: createRemoteJWKSet(new URL(`https://auth.privy.io/api/v1/apps/${appId}/jwks.json`)),
    };
  }

  try {
    const { payload } = await jwtVerify(token, jwks.keys, {
      issuer: 'privy.io',
      audience: appId,
      algorithms: ['ES256'],
    });
    if (!payload.sub) throw new Error('Missing subject');
    return { ok: true, privyUserId: payload.sub };
  } catch {
    return { ok: false, status: 401, message: 'Your session has expired. Sign in again.' };
  }
}
