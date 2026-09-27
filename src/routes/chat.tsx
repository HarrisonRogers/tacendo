import { useCallback, useMemo } from 'react'
import { useQuery } from 'convex/react'
import { usePrivy } from '@privy-io/react-auth'
import { useWallets } from '@privy-io/react-auth/solana'
import { createFileRoute } from '@tanstack/react-router'
import { api } from '../../convex/_generated/api'
import AuthGate from '../components/auth/authGate'
import Workspace from '../components/chat/workspace'
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount'
import VaultGate, { useVault } from '../components/vault/vaultGate'
import { getWorkspaceInfo } from '../functions/site'
import { useEncryptedHistory } from '../hooks/useEncryptedHistory'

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
  const user = useQuery(api.users.current)
  if (!user) return <main className="h-dvh bg-[#120f17]" aria-busy />
  // Keyed so switching accounts never reuses another account's unlocked key.
  return (
    <VaultGate key={user._id} userId={user._id}>
      <UnlockedWorkspace address={user.walletAddress} />
    </VaultGate>
  )
}

function UnlockedWorkspace({ address }: { address: string }) {
  const { description, inferenceConnected } = Route.useLoaderData()
  const { getAccessToken, logout } = usePrivy()
  const { wallets } = useWallets()
  const { lock } = useVault()
  const history = useEncryptedHistory()

  const signOut = useCallback(async () => {
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the Privy logout still applies.
    await Promise.allSettled(wallets.map(wallet => wallet.disconnect()))
    await logout()
  }, [wallets, logout])

  const account = useMemo<WorkspaceAccount>(
    () => ({ address, onSignOut: signOut, onLock: lock }),
    [address, signOut, lock],
  )

  return (
    <Workspace
      description={description}
      inferenceConnected={inferenceConnected}
      getAccessToken={getAccessToken}
      account={account}
      history={history}
    />
  )
}
