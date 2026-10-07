import { useCallback, useMemo, useRef, useState } from 'react'
import type { UIMessage } from 'ai'
import type { ChatLocation, ChatSection } from '../components/sidebar/chatSidebar'
import { ChatNotFoundError } from '../lib/historyMessages'
import type { DeviceHistory } from './useDeviceHistory'
import type { ChatHistory } from './useEncryptedHistory'

export type WorkspaceHistory = {
  sections: ChatSection[]
  // Whether chats can be loaded by ID yet.
  ready: boolean
  // Whether a chat (or, for null, the next new chat) is synced rather than
  // kept on this device.
  isSynced: (chatId: string | null) => boolean
  // Keeps a chat that isn't saved yet on this device instead of syncing it,
  // or undoes that. Has no effect once the chat is saved.
  keepOnDevice: (chatId: string, onDevice: boolean) => void
  load: (chatId: string) => Promise<UIMessage[]>
  sync: (chatId: string, messages: UIMessage[]) => Promise<void>
  remove: (chatId: string) => Promise<void>
  // Moves a saved chat between this device and synced history, while synced
  // history is unlocked. If the move fails, the chat stays where it was.
  move?: (chatId: string, to: ChatLocation) => Promise<void>
  // Chats being moved, by where they're going.
  moving: ReadonlyMap<string, ChatLocation>
}

// Combines chats on this device with synced chats when they're unlocked. New
// chats are synced while synced history is unlocked and kept on this device
// otherwise, unless kept on this device. Turning sync on never uploads
// existing device chats; each one is moved only when the user asks, and a
// synced chat can be moved back to this device the same way.
export function useWorkspaceHistory(
  device: DeviceHistory,
  synced: ChatHistory | undefined,
  onUnlockSynced?: () => void,
): WorkspaceHistory {
  // New chats kept on this device while synced history is unlocked. Once
  // saved, `device.has` keeps them there.
  const [deviceOnly, setDeviceOnly] = useState<ReadonlySet<string>>(() => new Set())
  // Chats being moved. Loads, saves and deletes of a chat wait for its move,
  // so nothing lands on the copy being replaced.
  const movesRef = useRef(new Map<string, Promise<void>>())
  const [moving, setMoving] = useState<ReadonlyMap<string, ChatLocation>>(() => new Map())
  // Where moved chats ended up. A ref, so callbacks from before a move send
  // the chat to its new place too.
  const movedRef = useRef(new Map<string, ChatLocation>())

  const isSynced = useCallback((chatId: string | null) => {
    if (!synced) return false
    if (chatId === null) return true
    const moved = movedRef.current.get(chatId)
    if (moved) return moved === 'synced'
    return !device.has(chatId) && !deviceOnly.has(chatId)
  }, [device, synced, deviceOnly])

  // Runs once any move of the chat settles, whether or not it succeeded.
  const afterMove = useCallback(<T>(chatId: string, run: () => Promise<T>) => {
    const move = movesRef.current.get(chatId)
    return move ? move.catch(() => {}).then(run) : run()
  }, [])

  const keepOnDevice = useCallback((chatId: string, onDevice: boolean) => {
    setDeviceOnly(current => {
      if (current.has(chatId) === onDevice) return current
      const next = new Set(current)
      if (onDevice) next.add(chatId)
      else next.delete(chatId)
      return next
    })
  }, [])

  const load = useCallback((chatId: string) => afterMove(chatId, () => {
    if (isSynced(chatId)) return synced!.load(chatId)
    // Without synced history, a chat not on this device may be a locked synced chat.
    if (!device.has(chatId)) return Promise.reject(new ChatNotFoundError(Boolean(onUnlockSynced)))
    return device.load(chatId)
  }), [device, synced, isSynced, onUnlockSynced, afterMove])

  const sync = useCallback((chatId: string, messages: UIMessage[]) => afterMove(chatId, () => {
    return isSynced(chatId) ? synced!.sync(chatId, messages) : device.sync(chatId, messages)
  }), [device, synced, isSynced, afterMove])

  const remove = useCallback((chatId: string) => afterMove(chatId, () => {
    return isSynced(chatId) ? synced!.remove(chatId) : device.remove(chatId)
  }), [device, synced, isSynced, afterMove])

  // Copies the chat to the other place under the same ID, so its URL keeps
  // working, then deletes the original. Moving to synced history encrypts it
  // under a new chat key like any synced chat, so only ciphertext is
  // uploaded; moving to this device deletes it from every device.
  const move = useMemo(() => {
    if (!synced) return undefined
    return (chatId: string, to: ChatLocation) => {
      const existing = movesRef.current.get(chatId)
      if (existing) return existing
      const from = isSynced(chatId) ? synced : device
      const into = to === 'synced' ? synced : device
      if (from === into) return Promise.resolve()
      const run = (async () => {
        const messages = await from.load(chatId)
        try {
          await into.sync(chatId, messages)
          await from.remove(chatId)
        } catch (error) {
          // Don't leave a partial copy behind. The original is untouched:
          // each delete is a single transaction.
          await into.remove(chatId).catch(() => {})
          throw error
        }
        movedRef.current.set(chatId, to)
      })()
      const markMoving = (isMoving: boolean) => setMoving(current => {
        if (current.has(chatId) === isMoving) return current
        const next = new Map(current)
        if (isMoving) next.set(chatId, to)
        else next.delete(chatId)
        return next
      })
      movesRef.current.set(chatId, run)
      markMoving(true)
      void run.catch(() => {}).finally(() => {
        movesRef.current.delete(chatId)
        markMoving(false)
      })
      return run
    }
  }, [device, synced, isSynced])

  const sections = useMemo<ChatSection[]>(() => {
    const deviceSection: ChatSection = {
      id: 'device',
      label: 'Recent',
      chats: device.chats,
      emptyText: 'No recent chats yet.',
    }
    if (synced) {
      return [
        { id: 'synced', label: 'Synced', chats: synced.chats, emptyText: 'New chats will sync to your devices.', onLoadMore: synced.loadMore, receivesNewChats: true, moveTo: 'device' },
        { ...deviceSection, label: 'On this device', emptyText: 'No chats saved only on this device.', moveTo: 'synced' },
      ]
    }
    if (onUnlockSynced) {
      return [
        { id: 'synced', label: 'Synced', chats: [], emptyText: 'Synced chats are locked.', action: { label: 'Unlock synced chats', onClick: onUnlockSynced } },
        { ...deviceSection, label: 'On this device', receivesNewChats: true },
      ]
    }
    return [{ ...deviceSection, receivesNewChats: true }]
  }, [device.chats, synced, onUnlockSynced])

  return useMemo(
    () => ({ sections, ready: device.ready, isSynced, keepOnDevice, load, sync, remove, move, moving }),
    [sections, device.ready, isSynced, keepOnDevice, load, sync, remove, move, moving],
  )
}
