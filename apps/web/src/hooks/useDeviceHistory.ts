import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UIMessage } from 'ai'
import type { ChatSummary } from '../components/sidebar/chatSidebar'
import {
  deleteDeviceChat,
  deviceKey,
  listDeviceChats,
  readDeviceAttachments,
  readDeviceMessages,
  requestPersistentStorage,
  writeDeviceChat,
} from '../lib/deviceHistoryStore'
import { captureError } from '../lib/analytics'
import { bytesToDataUrl, dataUrlBytes } from '../lib/attachments'
import { GUEST_HISTORY_ID } from '../lib/guest'
import {
  fileParts,
  restoreMessage,
  savableMessages,
  serializeMessage,
  storedFileCount,
  storedMessage,
  titleFrom,
} from '../lib/historyMessages'
import { contexts, decryptBytes, decryptText, encryptBytes, encryptText } from '../lib/vaultCrypto'

export type DeviceHistory = {
  chats: ChatSummary[]
  // Whether the saved chats have been listed, so `has` can be relied on.
  ready: boolean
  // Whether the chat is saved on this device (rather than synced).
  has: (chatId: string) => boolean
  load: (chatId: string) => Promise<UIMessage[]>
  sync: (chatId: string, messages: UIMessage[]) => Promise<void>
  remove: (chatId: string) => Promise<void>
}

// Chats saved only in this browser; see src/lib/deviceHistoryStore.ts.
export function useDeviceHistory(userId: string): DeviceHistory {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [ready, setReady] = useState(false)
  const idsRef = useRef(new Set<string>())
  // `${chatId}:${messageId}` for messages whose attachments are saved. A
  // message's files never change, so they're written once.
  const savedFilesRef = useRef(new Set<string>())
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
      if (!cancelled) setReady(true)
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
      const fileCount = storedFileCount(message)
      const attachments = fileCount ? await readDeviceAttachments(userId, chatId, message.id) : []
      const files = message.parts.filter(part => part.type === 'file')
      const urls = await Promise.all(attachments.map(async (attachment, index) => {
        if (attachment.index !== index || !files[index]) throw new Error('Invalid attachment.')
        const bytes = await decryptBytes(key, attachment.payload, contexts.attachment(userId, chatId, message.id, index))
        return bytesToDataUrl(bytes, files[index].mediaType)
      }))
      messages.push(restoreMessage(message, urls))
      if (fileCount) savedFilesRef.current.add(`${chatId}:${message.id}`)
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
      const newFiles = list.filter(message => fileParts(message).length && !savedFilesRef.current.has(`${chatId}:${message.id}`))
      const [encryptedTitle, records, attachments] = await Promise.all([
        encryptText(key, title, contexts.chatTitle(userId, chatId)),
        Promise.all(list.map(async (message, seq) => ({
          userId,
          chatId,
          seq,
          messageId: message.id,
          payload: await encryptText(key, serializeMessage(message), contexts.message(userId, chatId, message.id, seq)),
        }))),
        Promise.all(newFiles.flatMap(message => fileParts(message).map(async (file, index) => ({
          userId,
          chatId,
          messageId: message.id,
          index,
          payload: await encryptBytes(key, dataUrlBytes(file.url), contexts.attachment(userId, chatId, message.id, index)),
        })))),
      ])
      await writeDeviceChat({ userId, chatId, title: encryptedTitle, updatedAt: Date.now() }, records, attachments)
      newFiles.forEach(message => savedFilesRef.current.add(`${chatId}:${message.id}`))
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
      for (const saved of savedFilesRef.current) {
        if (saved.startsWith(`${chatId}:`)) savedFilesRef.current.delete(saved)
      }
      setChats(current => current.filter(chat => chat.id !== chatId))
    })
    queueRef.current = run
    return run
  }, [userId])

  return useMemo(() => ({ chats, ready, has, load, sync, remove }), [chats, ready, has, load, sync, remove])
}

// The account's chats on this device, after moving in chats made here before
// signing in. Each guest chat is re-encrypted under the account's device key
// (encryption is bound to the user ID), then removed from guest storage, so
// it's claimed by the first account to sign in on this device. History isn't
// ready until that's done, so a guest chat open in the URL is found.
export function useAccountDeviceHistory(userId: string): DeviceHistory {
  const device = useDeviceHistory(userId)
  const guest = useDeviceHistory(GUEST_HISTORY_ID)
  const [claimed, setClaimed] = useState(false)
  const claimingRef = useRef(false)

  useEffect(() => {
    if (!device.ready || !guest.ready || claimingRef.current) return
    claimingRef.current = true
    void (async () => {
      // Oldest first, so the newest stays at the top of the list.
      for (const chat of [...guest.chats].reverse()) {
        try {
          await device.sync(chat.id, await guest.load(chat.id))
          await guest.remove(chat.id)
        } catch (error) {
          // Left in guest storage and tried again on the next visit.
          captureError(error, 'guest_claim')
        }
      }
      setClaimed(true)
    })()
  }, [device, guest])

  return useMemo(() => ({ ...device, ready: device.ready && claimed }), [device, claimed])
}
