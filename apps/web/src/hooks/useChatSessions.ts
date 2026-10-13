import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Chat } from '@ai-sdk/react'
import { APICallError, type UIMessage } from 'ai'
import { captureError } from '../lib/analytics'
import type { EncryptedChatRequest } from '../lib/confidentialChat'
import { createConfidentialChatTransport } from '../lib/confidentialTransport'
import type { WorkspaceHistory } from './useWorkspaceHistory'

// Replies that can stream at once, across all chats. Each one holds its own
// credit reservation and model capacity.
export const MAX_RUNNING_REPLIES = 3

export type ChatSession = {
  id: string
  chat: Chat<UIMessage>
  // Saved to history, so it has a URL and a sidebar entry.
  saved: boolean
  // Set once the chat is deleted, so a stopped reply isn't saved again.
  deleted: boolean
  // A finished reply that couldn't be saved yet. It's saved with the chat's
  // next message.
  saveError: string | null
}

// How a reply that finished in the background ended.
export type ReplyOutcome = 'done' | 'error'

// Times from performance.now(), so the reply's timers keep counting from when
// it started, however often the chat is left and opened again.
export type ChatTiming = {
  replyStartedAt?: number
  // By assistant message ID: from the first reasoning to the first text.
  reasoning: Map<string, { startedAt: number, endedAt?: number }>
}

type ChatSessionsOptions = {
  history?: WorkspaceHistory
  getAccessToken: () => Promise<string | null>
  // Reply length cap for every chat; fixed when each chat is created.
  maxOutputTokens?: EncryptedChatRequest['max_tokens']
  // Told the status /api/chat answered each request with.
  onResponse?: (status: number) => void
  // Whether the chat is the one on screen.
  isShown: (chatId: string) => boolean
  // Called when a chat's first message is saved.
  onSaved: (chatId: string) => void
  // Called when a reply finishes in a chat that isn't on screen.
  onReplyFinished?: (chatId: string, outcome: ReplyOutcome) => void
  // Called when a reply in any chat ends on its own and is saved.
  onReplyDone?: (chatId: string) => void
}

// A prompt that couldn't be saved, so wasn't sent. Reported where it's thrown.
class PromptNotSavedError extends Error {}

export function isRunning(session: ChatSession) {
  return session.chat.status === 'submitted' || session.chat.status === 'streaming'
}

// Each chat has its own AI SDK Chat, so a reply keeps streaming, and saves to
// its own chat, while another chat is open. Only the shown chat and chats that
// are replying or hold something unsaved are kept; other chats reload from
// history when opened, so they pick up changes from other devices.
export function useChatSessions(options: ChatSessionsOptions) {
  const optionsRef = useRef(options)
  optionsRef.current = options
  const sessionsRef = useRef(new Map<string, ChatSession>())
  // Kept by chat ID rather than on the session, which is forgotten once its
  // reply is saved. Both hold only times and outcomes, never content.
  const timingsRef = useRef(new Map<string, ChatTiming>())
  // Replies that finished in the background, until their chat is opened.
  const outcomesRef = useRef(new Map<string, ReplyOutcome>())
  const listenersRef = useRef(new Set<() => void>())
  const versionRef = useRef(0)

  const emit = useCallback(() => {
    versionRef.current++
    listenersRef.current.forEach(listener => listener())
  }, [])

  const timingFor = useCallback((chatId: string) => {
    let timing = timingsRef.current.get(chatId)
    if (!timing) {
      timing = { reasoning: new Map() }
      timingsRef.current.set(chatId, timing)
    }
    return timing
  }, [])

  // Keeps a chat while it's on screen, which also marks its reply as seen.
  const retain = useCallback((session: ChatSession) => {
    const seen = outcomesRef.current.delete(session.id)
    if (sessionsRef.current.get(session.id) === session) {
      if (seen) emit()
      return
    }
    sessionsRef.current.set(session.id, session)
    emit()
  }, [emit])

  // Forgets a chat unless it's shown, replying, or holding something unsaved.
  const release = useCallback((session: ChatSession) => {
    if (sessionsRef.current.get(session.id) !== session) return
    const { history, isShown } = optionsRef.current
    const unsaved = !session.deleted && Boolean(history) && (
      session.saveError !== null || (!session.saved && session.chat.messages.length > 0)
    )
    if (isShown(session.id) || isRunning(session) || unsaved) return
    sessionsRef.current.delete(session.id)
    emit()
  }, [emit])

  const create = useCallback((id: string, messages: UIMessage[] = [], saved = false): ChatSession => {
    const chat = new Chat<UIMessage>({
      id,
      messages,
      // Encrypted in this browser to the model's attested gateway; the app's
      // server only relays ciphertext. See src/lib/confidentialTransport.ts.
      transport: createConfidentialChatTransport({
        // Read per request so a refreshed token is always used.
        getAccessToken: () => optionsRef.current.getAccessToken(),
        maxOutputTokens: optionsRef.current.maxOutputTokens,
        onResponse: status => optionsRef.current.onResponse?.(status),
        // Save the prompt (encrypted) before it's sent, so nothing is sent that
        // isn't in history. A failed save fails the request instead. Always
        // saves to this chat, whichever chat is on screen.
        beforeSend: async messages => {
          const { history } = optionsRef.current
          if (!history) return
          try {
            await history.sync(id, messages)
          } catch (error) {
            captureError(error, 'history_save')
            throw new PromptNotSavedError('Your message couldn’t be saved, so it wasn’t sent. Please retry.')
          }
          if (session.saveError !== null) {
            session.saveError = null
            emit()
          }
          if (!session.saved && !session.deleted) {
            session.saved = true
            emit()
            optionsRef.current.onSaved(id)
          }
        },
      }),
      onError: error => {
        if (error instanceof PromptNotSavedError) return
        // Signed out, out of credit, or the model is at capacity: shown to the
        // user and not a bug.
        if (APICallError.isInstance(error) && [401, 402, 429].includes(error.statusCode ?? 0)) return
        captureError(error, 'chat')
      },
      // Save the reply once it finishes, including a stopped partial reply.
      // Failed saves are retried with the next message.
      onFinish: ({ messages, isAbort, isDisconnect, isError }) => {
        const { history } = optionsRef.current
        // Only a reply that ended on its own; a chat's reply is stopped from
        // that chat, or when it's deleted or the workspace closes.
        const settle = (outcome: ReplyOutcome) => {
          release(session)
          if (isAbort || session.deleted) return
          if (outcome === 'done') optionsRef.current.onReplyDone?.(id)
          if (optionsRef.current.isShown(id)) return
          outcomesRef.current.set(id, outcome)
          emit()
          optionsRef.current.onReplyFinished?.(id, outcome)
        }
        if (isError || isDisconnect || session.deleted || !history) {
          settle(isError || isDisconnect ? 'error' : 'done')
          return
        }
        history.sync(id, messages).then(
          () => { session.saveError = null },
          (error: unknown) => {
            captureError(error, 'history_save')
            session.saveError = 'This reply couldn’t be saved yet. It will be saved when you send your next message in this chat.'
          },
        ).finally(() => {
          emit()
          settle(session.saveError === null ? 'done' : 'error')
        })
      },
    })
    const session: ChatSession = { id, chat, saved, deleted: false, saveError: null }
    const timing = timingFor(id)
    // Lets the sidebar and reply limit follow every chat, not just the shown one.
    chat['~registerStatusCallback'](() => {
      const now = performance.now()
      if (chat.status === 'submitted') timing.replyStartedAt = now
      else if (!isRunning(session)) {
        timing.reasoning.forEach(entry => { entry.endedAt ??= now })
      }
      emit()
    })
    // Times reasoning as it streams, before the throttled render shows it.
    chat['~registerMessagesCallback'](() => {
      const last = chat.messages.at(-1)
      if (last?.role !== 'assistant') return
      let entry = timing.reasoning.get(last.id)
      if (!entry && last.parts.some(part => part.type === 'reasoning' && part.text.trim())) {
        entry = { startedAt: performance.now() }
        timing.reasoning.set(last.id, entry)
      }
      if (entry && entry.endedAt === undefined && last.parts.some(part => part.type === 'text' && part.text.trim())) {
        entry.endedAt = performance.now()
      }
    })
    return session
  }, [emit, release, timingFor])

  // Locking, signing out or leaving the workspace ends every reply. These
  // chats aren't owned by useChat, so it doesn't stop them.
  useEffect(() => {
    const sessions = sessionsRef.current
    return () => {
      sessions.forEach(session => { void session.chat.stop() })
      sessions.clear()
    }
  }, [])

  const subscribe = useCallback((listener: () => void) => {
    listenersRef.current.add(listener)
    return () => { listenersRef.current.delete(listener) }
  }, [])
  const version = useSyncExternalStore(subscribe, () => versionRef.current, () => 0)

  const running = useMemo<ReadonlySet<string>>(
    () => new Set([...sessionsRef.current.values()].filter(isRunning).map(session => session.id)),
    // The sessions are mutable; the version changes whenever they do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  )

  const outcomes = useMemo<ReadonlyMap<string, ReplyOutcome>>(
    () => new Map(outcomesRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  )

  const get = useCallback((id: string) => sessionsRef.current.get(id), [])
  const timing = useCallback((id: string): ChatTiming | undefined => timingsRef.current.get(id), [])
  const forget = useCallback((id: string) => {
    timingsRef.current.delete(id)
    if (outcomesRef.current.delete(id)) emit()
  }, [emit])

  return { create, retain, release, get, timing, forget, running, outcomes }
}
