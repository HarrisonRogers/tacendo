import '@tanstack/react-start/server-only';
import { ConvexHttpClient } from 'convex/browser';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { api } from '@convex/_generated/api';

let jwks: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function convexUrl() {
  return (process.env.CONVEX_URL ?? process.env.VITE_CONVEX_URL)?.trim();
}

// Convex Auth issues tokens from the deployment's HTTP actions domain
// (.convex.site). Set CONVEX_SITE_URL where that can't be derived from the
// deployment URL (local or self-hosted backends).
function convexSiteUrl(deploymentUrl: string) {
  return (process.env.CONVEX_SITE_URL ?? process.env.VITE_CONVEX_SITE_URL)?.trim()
    || deploymentUrl.replace(/\.convex\.cloud\/?$/, '.convex.site');
}

export type SessionResult =
  | { ok: true; token: string }
  | { ok: false; status: 401 | 403 | 503; message: string };

// Verifies the Convex Auth access token (RS256, issued by this deployment),
// then asks Convex whether the caller is an active user.
// Never log the token or its claims.
export async function verifySession(request: Request): Promise<SessionResult> {
  const deploymentUrl = convexUrl();
  if (!deploymentUrl) {
    return { ok: false, status: 503, message: 'Sign-in is not configured on the server. Add VITE_CONVEX_URL.' };
  }

  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return { ok: false, status: 401, message: 'Sign in with your Solana wallet to chat.' };
  }

  const issuer = convexSiteUrl(deploymentUrl).replace(/\/$/, '');
  if (jwks?.issuer !== issuer) {
    jwks = { issuer, keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) };
  }
  try {
    const { payload } = await jwtVerify(token, jwks.keys, {
      issuer,
      audience: 'convex',
      algorithms: ['RS256'],
    });
    if (!payload.sub) throw new Error('Missing subject');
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

  return { ok: true, token };
}
