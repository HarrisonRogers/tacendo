import '@tanstack/react-start/server-only';
import { ConvexHttpClient } from 'convex/browser';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { api } from '../../convex/_generated/api';

let jwks: { appId: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function privyAppId() {
  return (process.env.PRIVY_APP_ID ?? process.env.VITE_PRIVY_APP_ID)?.trim();
}

function convexUrl() {
  return (process.env.CONVEX_URL ?? process.env.VITE_CONVEX_URL)?.trim();
}

export type SessionResult =
  | { ok: true; privyUserId: string; token: string }
  | { ok: false; status: 401 | 403 | 503; message: string };

// Verifies the Privy access token (ES256, issued by privy.io for this app),
// then asks Convex whether the caller is an active user.
// Never log the token or its claims.
export async function verifyPrivySession(request: Request): Promise<SessionResult> {
  const appId = privyAppId();
  const deploymentUrl = convexUrl();
  if (!appId || !deploymentUrl) {
    return { ok: false, status: 503, message: 'Sign-in is not configured on the server. Add PRIVY_APP_ID and VITE_CONVEX_URL.' };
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

  let privyUserId: string;
  try {
    const { payload } = await jwtVerify(token, jwks.keys, {
      issuer: 'privy.io',
      audience: appId,
      algorithms: ['ES256'],
    });
    if (!payload.sub) throw new Error('Missing subject');
    privyUserId = payload.sub;
  } catch {
    return { ok: false, status: 401, message: 'Your session has expired. Sign in again.' };
  }

  // Request-scoped client: never share an authenticated client between requests.
  const convex = new ConvexHttpClient(deploymentUrl);
  convex.setAuth(token);
  let user;
  try {
    user = await convex.query(api.users.queries.current.get, {});
  } catch {
    return { ok: false, status: 503, message: 'Unable to verify your account right now. Please retry.' };
  }
  if (user?.status !== 'active') {
    return { ok: false, status: 403, message: 'This account can’t use chat. Sign out and sign in with your Solana wallet.' };
  }

  return { ok: true, privyUserId, token };
}
