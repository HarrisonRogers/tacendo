import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConvex, useMutation, usePaginatedQuery } from 'convex/react'
import { usePrivy } from '@privy-io/react-auth'
import type { FunctionReturnType } from 'convex/server'
import { ConvexError } from 'convex/values'
import type { UIMessage } from 'ai'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { useVault } from '../components/vault/vaultGate'
import type { ChatSummary } from '../components/sidebar/chatSidebar'
import { bytesToDataUrl, dataUrlBytes, type AttachmentFilePart } from '../lib/attachments'
import {
  ChatNotFoundError,
  fileParts,
  restoreMessage,
  savableMessages,
  serializeMessage,
  storedMessage,
  titleFrom,
} from '../lib/historyMessages'
import {
  contexts,
  decryptBytes,
  decryptText,
  encryptBytes,
  encryptText,
  generateKey,
  unwrapKey,
  wrapKey,
  type EncryptedBlob,
} from '../lib/vaultCrypto'

export type ChatHistory = {
  chats: ChatSummary[]
  loadMore?: () => void
  // Decrypts a saved conversation. Throws if any message fails to decrypt or
  // validate, rather than showing a partial or reordered conversation.
  load: (chatId: string) => Promise<UIMessage[]>
  // Saves every unsaved message, then the last one, which makes it the end of
  // the saved conversation (replacing a regenerated reply).
  sync: (chatId: string, messages: UIMessage[]) => Promise<void>
  remove: (chatId: string) => Promise<void>
}

const CHAT_KEY_USAGES: KeyUsage[] = ['encrypt', 'decrypt']

// Another device changed the chat since this one last saved or loaded it; see
// convex/chats/mutations/save.ts.
function isStaleHistory(error: unknown) {
  return error instanceof ConvexError && (error.data as { code?: unknown } | null)?.code === 'staleHistory'
}

// A message's files must be uploaded again: another device removed them, or
// an upload expired before it was saved.
function isMissingAttachments(error: unknown) {
  return error instanceof ConvexError && (error.data as { code?: unknown } | null)?.code === 'missingAttachments'
}

type Upload = { storageId: Id<'_storage'>, iv: ArrayBuffer }

// The upload endpoint in convex/http.ts. HTTP actions are served from the
// deployment's .convex.site domain; set VITE_CONVEX_SITE_URL where that can't
// be derived from VITE_CONVEX_URL (e.g. a local or self-hosted backend).
function uploadEndpoint() {
  const site = (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined)?.trim()
    || (import.meta.env.VITE_CONVEX_URL as string | undefined)?.trim().replace(/\.convex\.cloud\/?$/, '.convex.site')
  if (!site) throw new Error('Upload failed.')
  return new URL('/chats/attachments', site).toString()
}

// Synced, encrypted chat history for the unlocked vault. Keys and plaintext live only
// in this hook's memory and are dropped when it unmounts on lock or sign-out.
export function useEncryptedHistory(): ChatHistory {
  const { userId, masterKey, trackSaves } = useVault()
  const convex = useConvex()
  const saveMessage = useMutation(api.chats.mutations.save.saveMessage)
  const { getAccessToken } = usePrivy()
  const deleteChat = useMutation(api.chats.mutations.remove.deleteChat)
  const { results, status, loadMore } = usePaginatedQuery(api.chats.queries.list.chats, {}, { initialNumItems: 10 })
  const [titles, setTitles] = useState(new Map<string, string | null>())

  const aliveRef = useRef(true)
  const keysRef = useRef(new Map<string, Promise<CryptoKey>>())
  // Chats created locally but not yet confirmed saved.
  const newChatsRef = useRef(new Map<string, Promise<{ wrappedKey: EncryptedBlob, title: EncryptedBlob }>>())
  // `${chatId}:${seq}:${messageId}` for messages confirmed saved.
  const savedRef = useRef(new Set<string>())
  // `${chatId}:${messageId}` for messages whose attachments are saved. A
  // message's files never change, so they're uploaded once.
  const savedFilesRef = useRef(new Set<string>())
  // Attachments uploaded but not yet saved with their message, reused when
  // the save is retried.
  const uploadsRef = useRef(new Map<string, Promise<Upload[]>>())
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const resultsRef = useRef(results)
  resultsRef.current = results

  useEffect(() => {
    aliveRef.current = true
    const keys = keysRef.current
    const newChats = newChatsRef.current
    const saved = savedRef.current
    const savedFiles = savedFilesRef.current
    const uploads = uploadsRef.current
    return () => {
      aliveRef.current = false
      keys.clear()
      newChats.clear()
      saved.clear()
      savedFiles.clear()
      uploads.clear()
    }
  }, [])

  const assertAlive = useCallback(() => {
    if (!aliveRef.current) throw new Error('History is locked.')
  }, [])

  const chatKey = useCallback((chatId: string, wrappedKey?: EncryptedBlob) => {
    let key = keysRef.current.get(chatId)
    if (!key) {
      key = (async () => {
        // A chat opened from a link may not be in the loaded pages.
        const wrapped = wrappedKey
          ?? resultsRef.current.find(chat => chat.chatId === chatId)?.wrappedKey
          ?? (await convex.query(api.chats.queries.list.chat, { chatId }))?.wrappedKey
        if (!wrapped) throw new ChatNotFoundError()
        return await unwrapKey(wrapped, masterKey, contexts.chatKey(userId, chatId), CHAT_KEY_USAGES)
      })()
      keysRef.current.set(chatId, key)
      key.catch(() => keysRef.current.delete(chatId))
    }
    return key
  }, [convex, masterKey, userId])

  useEffect(() => {
    let cancelled = false
    void Promise.all(results.map(async chat => {
      try {
        const key = await chatKey(chat.chatId, chat.wrappedKey)
        return [chat.chatId, await decryptText(key, chat.title, contexts.chatTitle(userId, chat.chatId))] as const
      } catch {
        return [chat.chatId, null] as const
      }
    })).then(entries => {
      if (!cancelled) setTitles(new Map(entries))
    })
    return () => { cancelled = true }
  }, [results, chatKey, userId])

  const chats = useMemo<ChatSummary[]>(() => results.map(chat => {
    const title = titles.get(chat.chatId)
    return { id: chat.chatId, title: title === undefined ? '…' : title ?? 'Unreadable chat' }
  }), [results, titles])

  // Resolves once every save queued so far, and any queued meanwhile, settles.
  const flush = useCallback(async () => {
    let pending: Promise<unknown>
    do {
      pending = queueRef.current
      await pending.catch(() => {})
    } while (pending !== queueRef.current)
  }, [])

  useEffect(() => trackSaves(flush), [trackSaves, flush])

  const load = useCallback(async (chatId: string) => {
    // A reply still saving would otherwise be missing, and the next message
    // would take its place.
    await flush()
    const key = await chatKey(chatId)
    const messages: UIMessage[] = []
    let cursor: string | null = null
    do {
      assertAlive()
      // Annotated: `cursor` feeds the arguments, which TypeScript can't infer through.
      const result: FunctionReturnType<typeof api.chats.queries.list.messages> = await convex.query(api.chats.queries.list.messages, { chatId, paginationOpts: { numItems: 100, cursor } })
      for (const item of result.page) {
        // The context binds each message to this account, chat, ID and
        // position, so a moved or swapped message fails to decrypt.
        const text = await decryptText(key, item.payload, contexts.message(userId, chatId, item.messageId, item.seq))
        const message = storedMessage.parse(JSON.parse(text))
        if (message.id !== item.messageId || item.seq !== messages.length) throw new Error('Invalid message.')
        const files = message.parts.filter(part => part.type === 'file')
        const urls = await Promise.all(item.attachments.map(async (attachment, index) => {
          if (attachment.index !== index || !files[index] || !attachment.url) throw new Error('Invalid attachment.')
          const response = await fetch(attachment.url)
          if (!response.ok) throw new Error('Attachment unavailable.')
          const ct = await response.arrayBuffer()
          const bytes = await decryptBytes(key, { v: 1, iv: attachment.iv, ct }, contexts.attachment(userId, chatId, message.id, index))
          return bytesToDataUrl(bytes, files[index].mediaType)
        }))
        messages.push(restoreMessage(message, urls))
        if (files.length) savedFilesRef.current.add(`${chatId}:${message.id}`)
      }
      cursor = result.isDone ? null : result.continueCursor
    } while (cursor !== null)
    assertAlive()
    messages.forEach((message, seq) => savedRef.current.add(`${chatId}:${seq}:${message.id}`))
    return messages
  }, [chatKey, convex, userId, assertAlive, flush])

  const createChat = useCallback((chatId: string, firstMessage: UIMessage) => {
    const created = (async () => {
      const key = await generateKey(CHAT_KEY_USAGES)
      const wrappedKey = await wrapKey(key, masterKey, contexts.chatKey(userId, chatId))
      const title = await encryptText(key, titleFrom(firstMessage), contexts.chatTitle(userId, chatId))
      return { wrappedKey, title }
    })()
    const key = created.then(({ wrappedKey }) => unwrapKey(wrappedKey, masterKey, contexts.chatKey(userId, chatId), CHAT_KEY_USAGES))
    keysRef.current.set(chatId, key)
    newChatsRef.current.set(chatId, created)
    key.catch(() => {
      keysRef.current.delete(chatId)
      newChatsRef.current.delete(chatId)
    })
  }, [masterKey, userId])

  // Encrypts and uploads one file. Only ciphertext leaves the browser.
  const upload = useCallback(async (key: CryptoKey, chatId: string, messageId: string, index: number, file: AttachmentFilePart): Promise<Upload> => {
    const { iv, ct } = await encryptBytes(key, dataUrlBytes(file.url), contexts.attachment(userId, chatId, messageId, index))
    const token = await getAccessToken()
    assertAlive()
    if (!token) throw new Error('Upload failed.')
    const response = await fetch(uploadEndpoint(), {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: ct,
    })
    if (!response.ok) throw new Error('Upload failed.')
    const { storageId } = await response.json() as { storageId: Id<'_storage'> }
    return { storageId, iv }
  }, [getAccessToken, userId, assertAlive])

  const saveOne = useCallback(async (chatId: string, message: UIMessage, seq: number, prevMessageId?: string) => {
    const key = await chatKey(chatId)
    const newChat = await newChatsRef.current.get(chatId)
    const payload = await encryptText(key, serializeMessage(message), contexts.message(userId, chatId, message.id, seq))
    const files = fileParts(message)
    const filesKey = `${chatId}:${message.id}`
    const attachments = async () => {
      if (!files.length) return undefined
      if (savedFilesRef.current.has(filesKey)) return files.map(() => null)
      let uploads = uploadsRef.current.get(filesKey)
      if (!uploads) {
        uploads = Promise.all(files.map((file, index) => upload(key, chatId, message.id, index, file)))
        uploadsRef.current.set(filesKey, uploads)
        uploads.catch(() => uploadsRef.current.delete(filesKey))
      }
      return await uploads
    }
    const save = async () => {
      const args = { chatId, newChat, messageId: message.id, seq, prevMessageId, payload, attachments: await attachments() }
      assertAlive()
      await saveMessage(args)
    }
    try {
      await save()
    } catch (error) {
      if (!isMissingAttachments(error)) throw error
      savedFilesRef.current.delete(filesKey)
      uploadsRef.current.delete(filesKey)
      await save()
    }
    newChatsRef.current.delete(chatId)
    savedRef.current.add(`${chatId}:${seq}:${message.id}`)
    if (files.length) {
      savedFilesRef.current.add(filesKey)
      uploadsRef.current.delete(filesKey)
    }
  }, [chatKey, saveMessage, upload, userId, assertAlive])

  const sync = useCallback((chatId: string, messages: UIMessage[]) => {
    // Serialized so saves from one reply can't land after the next one's.
    const run = queueRef.current.catch(() => {}).then(async () => {
      assertAlive()
      const list = savableMessages(messages)
      if (!list.length) return
      if (!keysRef.current.has(chatId)) createChat(chatId, list[0])
      const saveAll = async (skipSaved: boolean) => {
        for (const [seq, message] of list.entries()) {
          const isLast = seq === list.length - 1
          if (skipSaved && !isLast && savedRef.current.has(`${chatId}:${seq}:${message.id}`)) continue
          await saveOne(chatId, message, seq, list[seq - 1]?.id)
        }
      }
      try {
        await saveAll(true)
      } catch (error) {
        if (!isStaleHistory(error)) throw error
        // Another device changed this chat. This device's copy wins: save all
        // of it again from the start.
        for (const saved of savedRef.current) {
          if (saved.startsWith(`${chatId}:`)) savedRef.current.delete(saved)
        }
        await saveAll(false)
      }
    })
    queueRef.current = run
    return run
  }, [createChat, saveOne, assertAlive])

  const remove = useCallback((chatId: string) => {
    // Queued after any save still in progress, which would otherwise bring the
    // chat back.
    const run = queueRef.current.catch(() => {}).then(async () => {
      assertAlive()
      await deleteChat({ chatId })
      keysRef.current.delete(chatId)
      newChatsRef.current.delete(chatId)
      for (const saved of [savedRef.current, savedFilesRef.current]) {
        for (const entry of saved) {
          if (entry.startsWith(`${chatId}:`)) saved.delete(entry)
        }
      }
      for (const entry of uploadsRef.current.keys()) {
        if (entry.startsWith(`${chatId}:`)) uploadsRef.current.delete(entry)
      }
    })
    queueRef.current = run
    return run
  }, [deleteChat, assertAlive])

  return useMemo(() => ({
    chats,
    loadMore: status === 'CanLoadMore' ? () => loadMore(10) : undefined,
    load,
    sync,
    remove,
  }), [chats, status, loadMore, load, sync, remove])
}
