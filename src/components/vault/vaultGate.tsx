import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { SetupVault, UnlockVault, VaultDialogScreens } from './vaultForms'
import { Dialog, DialogContent } from '../ui/dialog'
import { useSyncPrompt } from '../../hooks/useSyncPrompt'

export type SyncStatus = 'off' | 'locked' | 'unlocked'

type SyncControls = {
  userId: Id<'users'>
  status: SyncStatus
  // Set only while synced history is unlocked.
  masterKey: CryptoKey | null
  // Opens setup when sync is off, or unlock when it's locked.
  openSync: () => void
  // Waits for pending synced saves, then drops the master key.
  lock: () => Promise<void>
  // Synced history registers a function that resolves once its pending saves
  // settle; returns an unregister function.
  trackSaves: (flush: () => Promise<void>) => () => void
}

const SyncContext = createContext<SyncControls | null>(null)

export function useSync() {
  const sync = useContext(SyncContext)
  if (!sync) throw new Error('useSync must be used inside a VaultGate.')
  return sync
}

export function useVault() {
  const { userId, masterKey, lock, trackSaves } = useSync()
  if (!masterKey) throw new Error('useVault needs unlocked synced history.')
  return { userId, masterKey, lock, trackSaves }
}

// Sync is optional: without it, chats are saved only on this device. When the
// account has synced history, each visit starts at the unlock screen, which
// the user can skip to use this device's chats only. The master key is never
// persisted; locking, signing out or switching accounts drops it. Key this
// component by user ID so a different account never inherits an unlocked key.
export default function VaultGate({ userId, children }: { userId: Id<'users'>, children: ReactNode }) {
  const vault = useQuery(api.vaults.queries.current.get)
  const hasVault = Boolean(vault)
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null)
  // 'initial' until the user unlocks, skips, or opens setup or unlock from
  // the account menu.
  const [screen, setScreen] = useState<'initial' | 'setup' | 'unlock' | 'closed'>('initial')

  const unlock = useCallback((key: CryptoKey) => {
    setMasterKey(key)
    setScreen('closed')
  }, [])
  const close = useCallback(() => setScreen('closed'), [])
  const openSync = useCallback(() => setScreen(hasVault ? 'unlock' : 'setup'), [hasVault])
  const flushRef = useRef<(() => Promise<void>) | null>(null)
  const trackSaves = useCallback((flush: () => Promise<void>) => {
    flushRef.current = flush
    return () => {
      if (flushRef.current === flush) flushRef.current = null
    }
  }, [])
  // Locking unmounts synced history, which discards anything still queued, so
  // let pending saves finish first.
  const lock = useCallback(async () => {
    await flushRef.current?.()
    setMasterKey(null)
  }, [])

  const status: SyncStatus = masterKey ? 'unlocked' : hasVault ? 'locked' : 'off'
  const controls = useMemo(
    () => ({ userId, status, masterKey, openSync, lock, trackSaves }),
    [userId, status, masterKey, openSync, lock, trackSaves],
  )

  useSyncPrompt(userId, vault === null && screen !== 'setup', openSync)

  if (vault === undefined) return <main className="h-dvh bg-[#120f17]" aria-busy />
  // Each visit to an account with sync starts at the unlock page.
  if (!masterKey && vault && screen === 'initial') {
    return <UnlockVault userId={userId} vault={vault} onUnlock={unlock} onSkip={close} />
  }
  // Opened from the workspace (toast, account menu or sidebar), setup and
  // unlock show in a dialog over it. Setup stays open until it finishes, even
  // after the vault it creates appears in the query.
  const dialog = masterKey ? null
    : screen === 'setup' ? <SetupVault userId={userId} onUnlock={unlock} onCancel={close} />
      : screen === 'unlock' && vault ? <UnlockVault userId={userId} vault={vault} onUnlock={unlock} onSkip={close} />
        : null
  return (
    <SyncContext.Provider value={controls}>
      {children}
      {/* A stray click outside shouldn't discard an unsaved recovery key. */}
      <Dialog open={dialog !== null} disablePointerDismissal onOpenChange={open => { if (!open) close() }}>
        <DialogContent className="dark max-h-[calc(100dvh-2rem)] overflow-y-auto bg-[#1a1720] text-zinc-100 ring-white/10 sm:max-w-md">
          <VaultDialogScreens>{dialog}</VaultDialogScreens>
        </DialogContent>
      </Dialog>
    </SyncContext.Provider>
  )
}
