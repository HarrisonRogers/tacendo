import { useCallback, useMemo } from 'react'
import { usePrivy } from '@privy-io/react-auth'

// Adapts the Privy session to ConvexProviderWithAuth. Privy owns the session;
// getAccessToken refreshes an expiring token, so no second copy is kept here.
export function usePrivyConvexAuth() {
  const { ready, authenticated, getAccessToken } = usePrivy()

  const fetchAccessToken = useCallback(async () => {
    try {
      return await getAccessToken()
    } catch {
      return null
    }
  }, [getAccessToken])

  return useMemo(() => ({
    isLoading: !ready,
    isAuthenticated: authenticated,
    fetchAccessToken,
  }), [ready, authenticated, fetchAccessToken])
}
