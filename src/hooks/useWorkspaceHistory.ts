import { useCallback, useMemo, useState } from 'react'
import type { UIMessage } from 'ai'
import type { ChatSection } from '../components/sidebar/chatSidebar'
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
}

// Combines chats on this device with synced chats when they're unlocked. New
// chats are synced while synced history is unlocked and kept on this device
// otherwise, unless kept on this device. Turning sync on never uploads
// existing device chats.
export function useWorkspaceHistory(
  device: DeviceHistory,
  synced: ChatHistory | undefined,
  onUnlockSynced?: () => void,
): WorkspaceHistory {
  // New chats kept on this device while synced history is unlocked. Once
  // saved, `device.has` keeps them there.
  const [deviceOnly, setDeviceOnly] = useState<ReadonlySet<string>>(() => new Set())

  const isSynced = useCallback(
    (chatId: string | null) => Boolean(synced) && (chatId === null || (!device.has(chatId) && !deviceOnly.has(chatId))),
    [device, synced, deviceOnly],
  )

  const keepOnDevice = useCallback((chatId: string, onDevice: boolean) => {
    setDeviceOnly(current => {
      if (current.has(chatId) === onDevice) return current
      const next = new Set(current)
      if (onDevice) next.add(chatId)
      else next.delete(chatId)
      return next
    })
  }, [])

  const load = useCallback((chatId: string) => {
    if (isSynced(chatId)) return synced!.load(chatId)
    // Without synced history, a chat not on this device may be a locked synced chat.
    if (!device.has(chatId)) return Promise.reject(new ChatNotFoundError(Boolean(onUnlockSynced)))
    return device.load(chatId)
  }, [device, synced, isSynced, onUnlockSynced])

  const sync = useCallback((chatId: string, messages: UIMessage[]) => {
    return isSynced(chatId) ? synced!.sync(chatId, messages) : device.sync(chatId, messages)
  }, [device, synced, isSynced])

  const remove = useCallback((chatId: string) => {
    return device.has(chatId) || deviceOnly.has(chatId) || !synced ? device.remove(chatId) : synced.remove(chatId)
  }, [device, synced, deviceOnly])

  const sections = useMemo<ChatSection[]>(() => {
    const deviceSection: ChatSection = {
      id: 'device',
      label: 'Recent',
      chats: device.chats,
      emptyText: 'No recent chats yet.',
    }
    if (synced) {
      return [
        { id: 'synced', label: 'Synced', chats: synced.chats, emptyText: 'New chats will sync to your devices.', onLoadMore: synced.loadMore, receivesNewChats: true },
        { ...deviceSection, label: 'On this device', emptyText: 'No chats saved only on this device.' },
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

  return useMemo(() => ({ sections, ready: device.ready, isSynced, keepOnDevice, load, sync, remove }), [sections, device.ready, isSynced, keepOnDevice, load, sync, remove])
}
