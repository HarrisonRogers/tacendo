import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConvex, useMutation, usePaginatedQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ConvexError } from 'convex/values'
import type { UIMessage } from 'ai'
import { api } from '../../convex/_generated/api'
import { useVault } from '../components/vault/vaultGate'
import type { ChatSummary } from '../components/sidebar/chatSidebar'
import { savableMessages, serializeMessage, storedMessage, titleFrom } from '../lib/historyMessages'
import {
  contexts,
  decryptText,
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

// Synced, encrypted chat history for the unlocked vault. Keys and plaintext live only
// in this hook's memory and are dropped when it unmounts on lock or sign-out.
export function useEncryptedHistory(): ChatHistory {
  const { userId, masterKey, trackSaves } = useVault()
  const convex = useConvex()
  const saveMessage = useMutation(api.chats.mutations.save.saveMessage)
  const deleteChat = useMutation(api.chats.mutations.remove.deleteChat)
  const { results, status, loadMore } = usePaginatedQuery(api.chats.queries.list.chats, {}, { initialNumItems: 10 })
  const [titles, setTitles] = useState(new Map<string, string | null>())

  const aliveRef = useRef(true)
  const keysRef = useRef(new Map<string, Promise<CryptoKey>>())
  // Chats created locally but not yet confirmed saved.
  const newChatsRef = useRef(new Map<string, Promise<{ wrappedKey: EncryptedBlob, title: EncryptedBlob }>>())
  // `${chatId}:${seq}:${messageId}` for messages confirmed saved.
  const savedRef = useRef(new Set<string>())
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const resultsRef = useRef(results)
  resultsRef.current = results

  useEffect(() => {
    aliveRef.current = true
    const keys = keysRef.current
    const newChats = newChatsRef.current
    const saved = savedRef.current
    return () => {
      aliveRef.current = false
      keys.clear()
      newChats.clear()
      saved.clear()
    }
  }, [])

  const assertAlive = useCallback(() => {
    if (!aliveRef.current) throw new Error('History is locked.')
  }, [])

  const chatKey = useCallback((chatId: string, wrappedKey?: EncryptedBlob) => {
    let key = keysRef.current.get(chatId)
    if (!key) {
      wrappedKey ??= resultsRef.current.find(chat => chat.chatId === chatId)?.wrappedKey
      if (!wrappedKey) return Promise.reject(new Error('Chat not found.'))
      key = unwrapKey(wrappedKey, masterKey, contexts.chatKey(userId, chatId), CHAT_KEY_USAGES)
      keysRef.current.set(chatId, key)
      key.catch(() => keysRef.current.delete(chatId))
    }
    return key
  }, [masterKey, userId])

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
        messages.push(message)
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

  const saveOne = useCallback(async (chatId: string, message: UIMessage, seq: number, prevMessageId?: string) => {
    const key = await chatKey(chatId)
    const newChat = await newChatsRef.current.get(chatId)
    const payload = await encryptText(key, serializeMessage(message), contexts.message(userId, chatId, message.id, seq))
    assertAlive()
    await saveMessage({ chatId, newChat, messageId: message.id, seq, prevMessageId, payload })
    newChatsRef.current.delete(chatId)
    savedRef.current.add(`${chatId}:${seq}:${message.id}`)
  }, [chatKey, saveMessage, userId, assertAlive])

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
      for (const saved of savedRef.current) {
        if (saved.startsWith(`${chatId}:`)) savedRef.current.delete(saved)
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
