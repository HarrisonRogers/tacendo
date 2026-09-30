import { useCallback, useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { usePrivy } from '@privy-io/react-auth'
import { useWallets } from '@privy-io/react-auth/solana'
import { createFileRoute } from '@tanstack/react-router'
import { api } from '../../convex/_generated/api'
import AuthGate from '../components/auth/authGate'
import Workspace from '../components/chat/workspace'
import SettingsDialog from '../components/settings/settingsDialog'
import { toast } from '../components/ui/toast'
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount'
import VaultGate, { useSync } from '../components/vault/vaultGate'
import { getWorkspaceInfo } from '../functions/site'
import { useDeviceHistory } from '../hooks/useDeviceHistory'
import { useEncryptedHistory } from '../hooks/useEncryptedHistory'
import { useWorkspaceHistory, type WorkspaceHistory } from '../hooks/useWorkspaceHistory'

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
  const user = useQuery(api.users.queries.current.get)
  if (!user) return <main className="h-dvh bg-background" aria-busy />
  // Keyed so switching accounts never reuses another account's unlocked key.
  return (
    <VaultGate key={user._id} userId={user._id}>
      <HistoryWorkspace address={user.walletAddress} />
    </VaultGate>
  )
}

// Separate components so locking or unlocking remounts the workspace,
// discarding decrypted synced chats and any open conversation.
function HistoryWorkspace({ address }: { address: string }) {
  const { status } = useSync()
  return status === 'unlocked'
    ? <SyncedWorkspace address={address} />
    : <DeviceWorkspace address={address} />
}

function SyncedWorkspace({ address }: { address: string }) {
  const { userId } = useSync()
  const device = useDeviceHistory(userId)
  const synced = useEncryptedHistory()
  const history = useWorkspaceHistory(device, synced)
  return <SignedInWorkspaceView address={address} history={history} />
}

function DeviceWorkspace({ address }: { address: string }) {
  const { userId, status, openSync } = useSync()
  const device = useDeviceHistory(userId)
  const history = useWorkspaceHistory(device, undefined, status === 'locked' ? openSync : undefined)
  return <SignedInWorkspaceView address={address} history={history} />
}

function SignedInWorkspaceView({ address, history }: { address: string, history: WorkspaceHistory }) {
  const { description, inferenceConnected } = Route.useLoaderData()
  const { getAccessToken, logout } = usePrivy()
  const { wallets } = useWallets()
  const { status, openSync, lock } = useSync()
  // Already loaded by SignedInWorkspace; this shares its subscription.
  const user = useQuery(api.users.queries.current.get)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = useCallback(() => setSettingsOpen(true), [])

  const signOut = useCallback(async () => {
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the Privy logout still applies.
    await Promise.allSettled(wallets.map(wallet => wallet.disconnect()))
    await logout()
    // Account-specific toasts, like the sync prompt, don't apply once signed out.
    toast.close()
  }, [wallets, logout])

  const account = useMemo<WorkspaceAccount>(
    () => ({
      address,
      onSignOut: signOut,
      sync: { status, onAction: status === 'unlocked' ? lock : openSync },
      onOpenSettings: openSettings,
    }),
    [address, signOut, status, lock, openSync, openSettings],
  )

  return (
    <>
      <Workspace
        description={description}
        inferenceConnected={inferenceConnected}
        getAccessToken={getAccessToken}
        account={account}
        history={history}
        defaultModel={user?.defaultModel}
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} savedModel={user?.defaultModel ?? null} />
    </>
  )
}
