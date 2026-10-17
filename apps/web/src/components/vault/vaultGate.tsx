import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { ReplyRunningContext, SetupVault, UnlockVault } from './vaultForms'
import { Dialog, DialogContent } from '../ui/dialog'
import { toast } from '../ui/toast'
import { forgetVaultKey, rememberedVaultKey, rememberVaultKey } from '../../lib/vaultKeyStore'

type SyncStatus = 'off' | 'locked' | 'unlocked'

type SyncControls = {
  userId: Id<'users'>
  status: SyncStatus
  // Set only while synced history is unlocked.
  masterKey: CryptoKey | null
  // Opens setup when sync is off, or unlock when it's locked.
  openSync: () => void
  // Called after a reply finishes. Offers to set up or unlock sync after the
  // first reply, then every SYNC_PROMPT_EVERY replies.
  promptSync: () => void
  // Waits for pending synced saves, then drops the master key, including the
  // copy remembered on this device.
  lock: () => Promise<void>
  // Synced history registers a function that resolves once its pending saves
  // settle; returns an unregister function.
  trackSaves: (flush: () => Promise<void>) => () => void
  // Told whether a reply is running, so setup and unlock can warn that
  // finishing them stops it.
  setReplyRunning: (running: boolean) => void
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

// Sync is offered after the first reply, then once every this many replies.
const SYNC_PROMPT_EVERY = 5

// Replies since sync was last offered, remembered per account in this browser.
// Only a count; no chat data.
function syncPromptKey(userId: string) {
  return `private-ai:sync-prompt-replies:${userId}`
}

// Used when storage is blocked, so the count still lasts the visit.
const memoryReplyCounts = new Map<string, number>()

function writeRepliesSincePrompt(userId: string, replies: number) {
  memoryReplyCounts.set(userId, replies)
  try {
    localStorage.setItem(syncPromptKey(userId), String(replies))
  } catch {
    // Storage blocked; the in-memory count covers this visit.
  }
}

// Counts a finished reply and returns whether sync is due to be offered.
function countReplyForSyncPrompt(userId: string) {
  let stored: number | undefined
  try {
    const value = localStorage.getItem(syncPromptKey(userId))
    if (value !== null) stored = Number(value)
  } catch {
    stored = memoryReplyCounts.get(userId)
  }
  // Never offered (or an unreadable count): offer now.
  const replies = stored === undefined || !Number.isFinite(stored) ? SYNC_PROMPT_EVERY : stored + 1
  const due = replies >= SYNC_PROMPT_EVERY
  writeRepliesSincePrompt(userId, due ? 0 : replies)
  return due
}

// Sync is optional: without it, chats are saved only on this device. The
// workspace opens straight away, and sync is offered in a dialog after the
// first reply and every few replies after (see promptSync), or from the
// account menu. Once unlocked, the
// master key is remembered on this device (see src/lib/vaultKeyStore.ts), so
// reloading stays unlocked until the user locks synced chats or signs out. Key
// this component by user ID so a different account never inherits an unlocked
// key. `fallback` shows while the vault and any remembered key load.
export default function VaultGate({ userId, fallback, children }: { userId: Id<'users'>, fallback: ReactNode, children: ReactNode }) {
  const vault = useQuery(api.vaults.queries.current.get)
  const hasVault = Boolean(vault)
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null)
  // True until this device's remembered key, if any, has been checked.
  const [restoring, setRestoring] = useState(true)
  const [screen, setScreen] = useState<'setup' | 'unlock' | 'closed'>('closed')
  const [replyRunning, setReplyRunning] = useState(false)
  // Set when the user locks synced chats, so replies don't offer to unlock
  // them again this visit.
  const lockedOnPurposeRef = useRef(false)

  const unlock = useCallback((key: CryptoKey) => {
    setMasterKey(key)
    setScreen('closed')
  }, [])
  const close = useCallback(() => setScreen('closed'), [])
  const openSync = useCallback(() => {
    // Opening it by hand counts as an offer, so replies wait a full cycle.
    writeRepliesSincePrompt(userId, 0)
    setScreen(hasVault ? 'unlock' : 'setup')
  }, [hasVault, userId])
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
    // Locking on purpose shouldn't be followed by an offer to unlock.
    lockedOnPurposeRef.current = true
    await flushRef.current?.()
    setMasterKey(null)
    try {
      await forgetVaultKey(userId)
    } catch {
      toast.add({
        title: 'Synced chats may unlock on reload',
        description: 'This browser couldn’t remove the saved key. Clear this site’s data to make sure they stay locked.',
      })
    }
  }, [userId])

  const vaultTag = vault?.recoveryWrappedKey.ct
  // The key last saved to this device's storage, or found there on load.
  const rememberedRef = useRef<CryptoKey | null>(null)
  // Picks up the key remembered on a previous visit. Without a vault there's
  // nothing to unlock, so any key left over is forgotten.
  useEffect(() => {
    if (!restoring || vault === undefined) return
    let cancelled = false
    void (async () => {
      let key: CryptoKey | null = null
      try {
        if (vaultTag) key = await rememberedVaultKey(userId, vaultTag)
        else await forgetVaultKey(userId)
      } catch {
        // Storage unavailable (e.g. blocked site data): unlock as usual.
      }
      if (cancelled) return
      rememberedRef.current = key
      if (key) setMasterKey(key)
      setRestoring(false)
    })()
    return () => { cancelled = true }
  }, [restoring, vault, vaultTag, userId])

  // Remembers the key once per unlock, so a vault update can't bring back a
  // key another tab has since locked. Waits for the vault to load, which can
  // lag just after setup creates it.
  useEffect(() => {
    if (!masterKey || !vaultTag || rememberedRef.current === masterKey) return
    rememberedRef.current = masterKey
    rememberVaultKey(userId, masterKey, vaultTag).catch(() => {
      // Storage unavailable: the next visit asks to unlock again.
    })
  }, [masterKey, vaultTag, userId])

  const status: SyncStatus = masterKey ? 'unlocked' : hasVault ? 'locked' : 'off'
  const promptSync = useCallback(() => {
    if (status === 'unlocked' || screen !== 'closed') return
    if (status === 'locked' && lockedOnPurposeRef.current) return
    if (!countReplyForSyncPrompt(userId)) return
    setScreen(status === 'locked' ? 'unlock' : 'setup')
  }, [status, screen, userId])
  const controls = useMemo(
    () => ({ userId, status, masterKey, openSync, promptSync, lock, trackSaves, setReplyRunning }),
    [userId, status, masterKey, openSync, promptSync, lock, trackSaves],
  )

  if (vault === undefined || restoring) return fallback
  // Setup and unlock show in a dialog over the workspace, opened after a
  // reply or from the account menu or sidebar. Setup stays open until it
  // finishes, even after the vault it creates appears in the query.
  const dialog = masterKey ? null
    : screen === 'setup' ? <SetupVault userId={userId} onUnlock={unlock} onCancel={close} />
      : screen === 'unlock' && vault ? <UnlockVault userId={userId} vault={vault} onUnlock={unlock} onSkip={close} />
        : null
  return (
    <SyncContext.Provider value={controls}>
      {children}
      {/* A stray click outside shouldn't discard an unsaved recovery key. */}
      <Dialog open={dialog !== null} disablePointerDismissal onOpenChange={open => { if (!open) close() }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <ReplyRunningContext.Provider value={replyRunning}>{dialog}</ReplyRunningContext.Provider>
        </DialogContent>
      </Dialog>
    </SyncContext.Provider>
  )
}
