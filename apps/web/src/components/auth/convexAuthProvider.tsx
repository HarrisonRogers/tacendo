import type { ReactNode } from 'react'
import { ConvexAuthProvider as ConvexAuthClientProvider } from '@convex-dev/auth/react'
import { ConvexReactClient } from 'convex/react'

const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL as string | undefined)?.trim()

export const convexConfigured = Boolean(CONVEX_URL)

// Browser-only singleton. Render this only in client-rendered routes so a
// server request never shares an authenticated client.
let client: ConvexReactClient | undefined
function getConvexClient() {
  client ??= new ConvexReactClient(CONVEX_URL!)
  return client
}

// Whether this browser holds a Convex Auth session, for pages that only need a
// hint and shouldn't open a connection. Mirrors Convex Auth's storage key: the
// refresh token, namespaced by the deployment URL without its punctuation.
// The session may still have expired, so never use this to gate access.
export function hasStoredSession() {
  if (!CONVEX_URL) return false
  try {
    return localStorage.getItem(`__convexAuthRefreshToken_${CONVEX_URL.replace(/[^a-zA-Z0-9]/g, '')}`) !== null
  } catch {
    return false
  }
}

// Convex Auth keeps the session in this browser's localStorage and refreshes
// the 7-day access token (convex/auth.ts) before it expires. Wallet sign-in has no OAuth or
// magic-link redirects, so a ?code= in the URL is never treated as one.
export default function ConvexAuthProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthClientProvider client={getConvexClient()} shouldHandleCode={false}>
      {children}
    </ConvexAuthClientProvider>
  )
}
