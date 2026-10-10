import { useCallback, useRef } from 'react'
import { useAuthToken } from '@convex-dev/auth/react'

// The current Convex Auth access token, for calls to the app's own server
// (/api/chat). Convex Auth refreshes it before it expires, so reading the
// latest value at request time is enough.
export function useAccessToken() {
  const token = useAuthToken()
  const tokenRef = useRef(token)
  tokenRef.current = token
  return useCallback(async () => tokenRef.current, [])
}
