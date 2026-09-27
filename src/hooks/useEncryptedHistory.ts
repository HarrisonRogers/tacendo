import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConvex, useMutation, usePaginatedQuery } from 'convex/react'
import type { UIMessage } from 'ai'
import { z } from 'zod'
import { api } from '../../convex/_generated/api'
import { useVault } from '../components/vault/vaultGate'
import type { ChatSummary } from '../components/sidebar/chatSidebar'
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
}

const CHAT_KEY_USAGES: KeyUsage[] = ['encrypt', 'decrypt']

const storedMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  parts: z.array(z.object({ type: z.literal('text'), text: z.string() })).min(1).max(128),
})

function textParts(message: UIMessage) {
  return message.parts.flatMap(part => part.type === 'text' && part.text ? [{ type: 'text' as const, text: part.text }] : [])
}

function titleFrom(message: UIMessage) {
  const text = textParts(message).map(part => part.text).join(' ').replace(/\s+/g, ' ').trim()
  return text.length > 80 ? `${text.slice(0, 79)}…` : text || 'New chat'
}

// Encrypted chat history for the unlocked vault. Keys and plaintext live only
// in this hook's memory and are dropped when it unmounts on lock or sign-out.
export function useEncryptedHistory(): ChatHistory {
  const { userId, masterKey } = useVault()
  const convex = useConvex()
  const saveMessage = useMutation(api.chats.mutations.save.saveMessage)
  const { results, status, loadMore } = usePaginatedQuery(api.chats.queries.list.chats, {}, { initialNumItems: 30 })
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

  const load = useCallback(async (chatId: string) => {
    const key = await chatKey(chatId)
    const messages: UIMessage[] = []
    let cursor: string | null = null
    do {
      assertAlive()
      const result = await convex.query(api.chats.queries.list.messages, { chatId, paginationOpts: { numItems: 100, cursor } })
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
  }, [chatKey, convex, userId, assertAlive])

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

  const saveOne = useCallback(async (chatId: string, message: UIMessage, seq: number) => {
    const key = await chatKey(chatId)
    const newChat = await newChatsRef.current.get(chatId)
    const plaintext = JSON.stringify({ id: message.id, role: message.role, parts: textParts(message) })
    const payload = await encryptText(key, plaintext, contexts.message(userId, chatId, message.id, seq))
    assertAlive()
    await saveMessage({ chatId, newChat, messageId: message.id, seq, payload })
    newChatsRef.current.delete(chatId)
    savedRef.current.add(`${chatId}:${seq}:${message.id}`)
  }, [chatKey, saveMessage, userId, assertAlive])

  const sync = useCallback((chatId: string, messages: UIMessage[]) => {
    // Serialized so saves from one reply can't land after the next one's.
    const run = queueRef.current.catch(() => {}).then(async () => {
      assertAlive()
      // Messages without text (a reply that failed before any output) aren't
      // saved, so positions match what the model sees.
      const list = messages.filter(message => textParts(message).length > 0 && (message.role === 'user' || message.role === 'assistant'))
      if (!list.length) return
      if (!keysRef.current.has(chatId)) createChat(chatId, list[0])
      for (const [seq, message] of list.entries()) {
        const isLast = seq === list.length - 1
        if (!isLast && savedRef.current.has(`${chatId}:${seq}:${message.id}`)) continue
        await saveOne(chatId, message, seq)
      }
    })
    queueRef.current = run
    return run
  }, [createChat, saveOne, assertAlive])

  return useMemo(() => ({
    chats,
    loadMore: status === 'CanLoadMore' ? () => loadMore(30) : undefined,
    load,
    sync,
  }), [chats, status, loadMore, load, sync])
}
