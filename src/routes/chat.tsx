import { useCallback, useMemo } from 'react'
import { useQuery } from 'convex/react'
import { usePrivy } from '@privy-io/react-auth'
import { useWallets } from '@privy-io/react-auth/solana'
import { createFileRoute } from '@tanstack/react-router'
import { api } from '../../convex/_generated/api'
import AuthGate from '../components/auth/authGate'
import Workspace from '../components/chat/workspace'
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount'
import { getWorkspaceInfo } from '../functions/site'

export const Route = createFileRoute('/chat')({
  ssr: 'data-only',
  loader: () => getWorkspaceInfo(),
  head: () => ({ meta: [{ title: 'Workspace — Private AI' }] }),
  component: ProtectedWorkspace,
})

function ProtectedWorkspace() {
  return <AuthGate><SignedInWorkspace /></AuthGate>
}

function SignedInWorkspace() {
  const { description, inferenceConnected } = Route.useLoaderData()
  const user = useQuery(api.users.current)
  const { getAccessToken, logout } = usePrivy()
  const { wallets } = useWallets()

  const signOut = useCallback(async () => {
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the Privy logout still applies.
    await Promise.allSettled(wallets.map(wallet => wallet.disconnect()))
    await logout()
  }, [wallets, logout])

  const address = user?.walletAddress
  const account = useMemo<WorkspaceAccount | undefined>(
    () => address ? { address, onSignOut: signOut } : undefined,
    [address, signOut],
  )

  return (
    <Workspace
      description={description}
      inferenceConnected={inferenceConnected}
      getAccessToken={getAccessToken}
      account={account}
    />
  )
}
