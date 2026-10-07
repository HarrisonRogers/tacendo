import type { ReactNode } from 'react'
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react'
import { usePrivyConvexAuth } from '../../hooks/usePrivyConvexAuth'

const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL as string | undefined)?.trim()

export const convexConfigured = Boolean(CONVEX_URL)

// Browser-only singleton. Render this only in client-rendered routes so a
// server request never shares an authenticated client.
let client: ConvexReactClient | undefined
function getConvexClient() {
  client ??= new ConvexReactClient(CONVEX_URL!)
  return client
}

export default function ConvexAuthProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={getConvexClient()} useAuth={usePrivyConvexAuth}>
      {children}
    </ConvexProviderWithAuth>
  )
}
