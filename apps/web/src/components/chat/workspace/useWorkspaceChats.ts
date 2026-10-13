import { useEffect, useRef, useState } from 'react'
import { toast } from '../../ui/toast'
import type { ChatLocation } from '../../sidebar/chatSidebar'
import { captureError } from '../../../lib/analytics'
import { ChatNotFoundError } from '../../../lib/historyMessages'
import { isRunning, useChatSessions, type ChatSession } from '../../../hooks/useChatSessions'
import { useReplyToasts } from './useReplyToasts'

type WorkspaceChatsOptions = Pick<Parameters<typeof useChatSessions>[0], 'history' | 'getAccessToken' | 'maxOutputTokens' | 'onResponse'> & {
  // Called when a reply, in any chat, finishes and is saved.
  onReplyDone?: () => void
  // The chat in the URL, when chats have URLs.
  urlChatId?: string
  // Puts a chat (or, for null, a new chat) in the URL. Without it, chats are
  // switched in place.
  onOpenChat?: (chatId: string | null, replace?: boolean) => void
  // Called whenever another chat is put on screen.
  onShow: () => void
}

// The chat on screen, and opening, starting, deleting and moving chats. Other
// chats keep replying in the background.
export function useWorkspaceChats({ history, getAccessToken, maxOutputTokens, onResponse, onReplyDone, urlChatId, onOpenChat, onShow }: WorkspaceChatsOptions) {
  // The chat being loaded from history, if any.
  const targetChatRef = useRef<string | null>(null)
  const loadTokenRef = useRef(0)
  const onOpenChatRef = useRef(onOpenChat)
  onOpenChatRef.current = onOpenChat
  const urlChatIdRef = useRef(urlChatId)
  urlChatIdRef.current = urlChatId
  const historyRef = useRef(history)
  historyRef.current = history
  // A chat opened from its URL starts loading once history is ready.
  const [loadingChat, setLoadingChat] = useState(() => Boolean(onOpenChat && history && urlChatId))
  const [historyError, setHistoryError] = useState<string | null>(null)
  // The chat on screen.
  const shownRef = useRef<ChatSession | null>(null)
  const openChatRef = useRef<((chatId: string) => void) | null>(null)
  const replyToasts = useReplyToasts()
  const sessions = useChatSessions({
    history,
    getAccessToken,
    maxOutputTokens,
    onResponse,
    isShown: chatId => shownRef.current?.id === chatId,
    // A new chat gets its URL once it's saved, replacing the new chat's. Not
    // if another chat has been opened since, or is being opened.
    onSaved: chatId => {
      if (shownRef.current?.id !== chatId || targetChatRef.current !== null || urlChatIdRef.current === chatId) return
      onOpenChatRef.current?.(chatId, true)
    },
    // A reply that finishes in another chat says so, with a way to open it.
    onReplyFinished: (chatId, outcome) => {
      const title = historyRef.current?.sections.flatMap(section => section.chats).find(chat => chat.id === chatId)?.title
      replyToasts.notify(chatId, outcome, title, () => openChatRef.current?.(chatId))
    },
    onReplyDone: () => onReplyDone?.(),
  })
  const [shown, setShown] = useState(() => sessions.create(crypto.randomUUID()))
  shownRef.current = shown
  useEffect(() => { sessions.retain(shownRef.current!) }, [sessions.retain])

  // Stops loading a chat, leaving the shown one on screen.
  const cancelLoad = () => {
    loadTokenRef.current++
    targetChatRef.current = null
    setLoadingChat(false)
  }

  // Puts a chat on screen. The previous one keeps replying in the background,
  // and is forgotten once it has nothing left to stream or save.
  const show = (next: ChatSession) => {
    const previous = shownRef.current
    cancelLoad()
    shownRef.current = next
    sessions.retain(next)
    setShown(next)
    if (previous && previous !== next) sessions.release(previous)
    setHistoryError(null)
    onShow()
    replyToasts.close(next.id)
  }

  const newChat = () => {
    const current = shownRef.current!
    // Already on a new chat.
    if (!current.saved && current.chat.messages.length === 0) {
      cancelLoad()
      setHistoryError(null)
      return
    }
    show(sessions.create(crypto.randomUUID()))
  }

  const selectChat = async (chatId: string) => {
    if (!history || chatId === targetChatRef.current) return
    if (chatId === shownRef.current?.id) {
      cancelLoad()
      return
    }
    // A chat that's still replying, or holds an unsaved reply, is shown as it is.
    const open = sessions.get(chatId)
    if (open) {
      show(open)
      return
    }
    targetChatRef.current = chatId
    const token = ++loadTokenRef.current
    setLoadingChat(true)
    setHistoryError(null)
    try {
      const loaded = await history.load(chatId)
      if (token !== loadTokenRef.current) return
      show(sessions.create(chatId, loaded, true))
    } catch (error) {
      // A missing chat is expected; one that won't decrypt is not.
      if (!(error instanceof ChatNotFoundError)) captureError(error, 'history_load')
      if (token !== loadTokenRef.current) return
      // Still showing the previous chat, so selecting this one again retries.
      targetChatRef.current = null
      setHistoryError(error instanceof ChatNotFoundError
        ? error.syncedLocked
          ? 'This chat isn’t saved on this device. If it’s a synced chat, unlock synced chats to open it.'
          : 'This chat couldn’t be found. It may have been deleted.'
        : 'This chat couldn’t be decrypted. It may be damaged or from another account.')
    } finally {
      if (token === loadTokenRef.current) setLoadingChat(false)
    }
  }

  const deleteChat = async (chatId: string) => {
    if (!history) return
    // A reply still streaming isn't saved again, which would bring the chat
    // back, and doesn't give it a URL.
    const session = sessions.get(chatId)
    if (session) session.deleted = true
    try {
      await history.remove(chatId)
    } catch (error) {
      captureError(error, 'history_delete')
      if (session) {
        session.deleted = false
        // A reply that finished meanwhile wasn't saved. One still streaming
        // saves when it finishes.
        if (!isRunning(session)) void history.sync(chatId, session.chat.messages).catch(() => {})
      }
      setHistoryError('This chat couldn’t be deleted. Please retry.')
      return
    }
    if (session) {
      void session.chat.stop()
      sessions.release(session)
    }
    sessions.forget(chatId)
    replyToasts.close(chatId)
    if (chatId === shownRef.current?.id || chatId === targetChatRef.current) {
      newChat()
      onOpenChat?.(null, true)
    }
  }

  // Moves a chat between this device and synced history. Its ID, and so its
  // URL, stay the same, so an open chat keeps its place.
  const moveChat = async (chatId: string, to: ChatLocation) => {
    if (!history?.move) return
    try {
      await history.move(chatId, to)
    } catch (error) {
      captureError(error, 'history_move')
      toast.add({
        type: 'error',
        title: to === 'synced' ? 'Chat couldn’t be synced' : 'Chat couldn’t be unsynced',
        description: `It’s still ${to === 'synced' ? 'saved on this device' : 'synced'}. Please retry.`,
      })
      return
    }
    toast.add(to === 'synced'
      ? { type: 'success', title: 'Chat synced', description: 'It’s now available on your other devices.' }
      : { type: 'success', title: 'Chat unsynced', description: 'It’s now saved only on this device and removed from your other devices.' })
  }

  // Follows the URL, including back and forward. Waits until history can
  // tell a chat on this device from a synced one. A URL that fails to load is
  // left as is, so unlocking synced chats can open it.
  const historyReady = history?.ready ?? false
  useEffect(() => {
    if (!onOpenChat || !historyReady) return
    if (urlChatId) void selectChat(urlChatId)
    else newChat()
  }, [urlChatId, historyReady])

  // Called directly as well as through the URL, which may not change (e.g.
  // retrying a chat that failed to load).
  const openChat = (chatId: string) => {
    void selectChat(chatId)
    onOpenChat?.(chatId)
  }
  openChatRef.current = openChat

  const startNewChat = () => {
    newChat()
    onOpenChat?.(null)
  }

  return { sessions, shown, loadingChat, historyError, openChat, startNewChat, deleteChat, moveChat }
}
