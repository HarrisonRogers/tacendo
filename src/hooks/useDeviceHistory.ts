import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UIMessage } from 'ai'
import type { ChatSummary } from '../components/sidebar/chatSidebar'
import {
  deleteDeviceChat,
  deviceKey,
  listDeviceChats,
  readDeviceMessages,
  requestPersistentStorage,
  writeDeviceChat,
} from '../lib/deviceHistoryStore'
import { savableMessages, serializeMessage, storedMessage, titleFrom } from '../lib/historyMessages'
import { contexts, decryptText, encryptText } from '../lib/vaultCrypto'

export type DeviceHistory = {
  chats: ChatSummary[]
  // Whether the chat is saved on this device (rather than synced).
  has: (chatId: string) => boolean
  load: (chatId: string) => Promise<UIMessage[]>
  sync: (chatId: string, messages: UIMessage[]) => Promise<void>
  remove: (chatId: string) => Promise<void>
}

// Chats saved only in this browser; see src/lib/deviceHistoryStore.ts.
export function useDeviceHistory(userId: string): DeviceHistory {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const idsRef = useRef(new Set<string>())
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const key = await deviceKey(userId)
        const records = await listDeviceChats(userId)
        const summaries = await Promise.all(records.map(async chat => {
          let title: string
          try {
            title = await decryptText(key, chat.title, contexts.chatTitle(userId, chat.chatId))
          } catch {
            title = 'Unreadable chat'
          }
          return { id: chat.chatId, title }
        }))
        if (cancelled) return
        summaries.forEach(chat => idsRef.current.add(chat.id))
        // Keep any chat saved while this was loading; it's the newest.
        setChats(current => [...current, ...summaries.filter(chat => !current.some(c => c.id === chat.id))])
      } catch {
        // Storage unavailable (e.g. blocked in private browsing). New chats
        // will fail to save and say so.
      }
    })()
    return () => { cancelled = true }
  }, [userId])

  const has = useCallback((chatId: string) => idsRef.current.has(chatId), [])

  const load = useCallback(async (chatId: string) => {
    // A reply still saving would otherwise be missing, and the next message
    // would take its place.
    await queueRef.current.catch(() => {})
    const key = await deviceKey(userId)
    const records = await readDeviceMessages(userId, chatId)
    const messages: UIMessage[] = []
    for (const record of records) {
      const text = await decryptText(key, record.payload, contexts.message(userId, chatId, record.messageId, record.seq))
      const message = storedMessage.parse(JSON.parse(text))
      if (message.id !== record.messageId || record.seq !== messages.length) throw new Error('Invalid message.')
      messages.push(message)
    }
    return messages
  }, [userId])

  const sync = useCallback((chatId: string, messages: UIMessage[]) => {
    // Serialized so an earlier save can't land after a later one.
    const run = queueRef.current.catch(() => {}).then(async () => {
      const list = savableMessages(messages)
      if (!list.length) return
      const key = await deviceKey(userId)
      // Encrypt everything first: an IndexedDB transaction closes if it waits
      // on anything else.
      const title = titleFrom(list[0])
      const [encryptedTitle, records] = await Promise.all([
        encryptText(key, title, contexts.chatTitle(userId, chatId)),
        Promise.all(list.map(async (message, seq) => ({
          userId,
          chatId,
          seq,
          messageId: message.id,
          payload: await encryptText(key, serializeMessage(message), contexts.message(userId, chatId, message.id, seq)),
        }))),
      ])
      await writeDeviceChat({ userId, chatId, title: encryptedTitle, updatedAt: Date.now() }, records)
      if (!idsRef.current.has(chatId)) requestPersistentStorage()
      idsRef.current.add(chatId)
      setChats(current => [{ id: chatId, title }, ...current.filter(chat => chat.id !== chatId)])
    })
    queueRef.current = run
    return run
  }, [userId])

  const remove = useCallback((chatId: string) => {
    // Queued after any save still in progress, which would otherwise bring the
    // chat back.
    const run = queueRef.current.catch(() => {}).then(async () => {
      await deleteDeviceChat(userId, chatId)
      idsRef.current.delete(chatId)
      setChats(current => current.filter(chat => chat.id !== chatId))
    })
    queueRef.current = run
    return run
  }, [userId])

  return useMemo(() => ({ chats, has, load, sync, remove }), [chats, has, load, sync, remove])
}
