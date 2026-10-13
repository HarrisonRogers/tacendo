import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { APICallError } from 'ai'
import { Link, useBlocker, type ShouldBlockFn } from '@tanstack/react-router'
import TacendoMark from '../ui/tacendoMark'
import { toast } from '../ui/toast'
import PromptBar, { type PromptBarAttachment } from './promptBar'
import ModelProviderIcon from './modelProviderIcon'
import MessageMarkdown from './messageMarkdown'
import MessageAttachments from './messageAttachments'
import ThoughtLine from './thoughtLine'
import ChatSidebar, { type ChatLocation, type ChatSection } from '../sidebar/chatSidebar'
import type { WorkspaceAccount } from '../sidebar/sidebarAccount'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '../animate-ui/components/radix/sidebar'
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '../ui/messageScroller'
import { useTheme } from '../theme/themeProvider'
import { captureError } from '../../lib/analytics'
import { canvasColors } from '../../lib/theme'
import { getModels } from '../../functions/models'
import type { WorkspaceHistory } from '../../hooks/useWorkspaceHistory'
import { MAX_RUNNING_REPLIES, isRunning, useChatSessions, type ChatSession } from '../../hooks/useChatSessions'
import { ChatNotFoundError, chatModel } from '../../lib/historyMessages'
import { GUEST_MAX_MESSAGE_BYTES, GUEST_MAX_OUTPUT_TOKENS } from '../../lib/guest'
import { receiptStatus } from '../../lib/confidentialTransport'
import type { ReasoningValue } from '../../lib/reasoning'
import {
  AttachmentError,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_IMAGES_PER_CHAT,
  attachmentAccept,
  isAttachmentPart,
  isImagePart,
  prepareAttachment,
  type AttachmentFilePart,
} from '../../lib/attachments'

const NO_EFFORTS: string[] = []

// Rotated through while the model reasons, so the wait doesn't read as stuck.
const THINKING_LABELS = [
  'Thinking…',
  'Pondering…',
  'Mulling it over…',
  'Reasoning…',
  'Considering…',
  'Reflecting…',
  'Deliberating…',
  'Contemplating…',
  'Connecting the dots…',
  'Puzzling it out…',
]

// The first of the models that's still offered, if any.
function offeredModel(catalog: { key: string }[], ...keys: (string | null | undefined)[]) {
  return keys.find(key => key && catalog.some(model => model.key === key)) ?? undefined
}

// Without history (preview mode), chats live only in memory.
const NO_HISTORY: ChatSection[] = [{ id: 'none', label: 'Recent', chats: [], emptyText: 'No recent chats yet.', receivesNewChats: true }]

const textEncoder = new TextEncoder()

// A visitor who hasn't connected a wallet. They get a few free messages on
// the cheapest models, with no files; the server enforces the same limits.
export type GuestAccess = {
  // Free messages left in this browser.
  messagesLeft: number
  // Told the status /api/chat answered each free message with.
  onResponse: (status: number) => void
  onConnectWallet: () => void
}

type WorkspaceProps = {
  description: string
  inferenceConnected: boolean
  getAccessToken: () => Promise<string | null>
  account?: WorkspaceAccount
  // When set, sending is disabled and this reason is shown above the composer.
  chatDisabledReason?: string
  // Saved history, synced or on this device; each message is saved before
  // it's sent for inference.
  history?: WorkspaceHistory
  // The user's saved default model, selected when the catalog loads or the
  // default changes, if it's available. Otherwise the app default is used.
  defaultModel?: string | null
  // When set, sending is disabled until the user tops up. The server still
  // refuses replies the remaining credit can't cover.
  outOfCredit?: boolean
  // True while the balance is still loading, so an unknown balance isn't
  // mistaken for enough to send the initial prompt.
  creditLoading?: boolean
  // Sent as the first message once the workspace is ready. If it can't be
  // sent, it's left in the composer instead.
  initialPrompt?: string
  // Called once the initial prompt has been sent or left in the composer.
  onInitialPromptHandled?: () => void
  // Opens the credits dialog, when billing is available.
  onTopUp?: () => void
  // Called when a reply, in any chat, finishes and is saved.
  onReplyDone?: () => void
  // The chat in the URL, when chats have URLs. The workspace follows it,
  // including back and forward.
  chatId?: string
  // Puts a chat (or, for null, a new chat) in the URL. Without it, chats are
  // switched in place.
  onOpenChat?: (chatId: string | null, replace?: boolean) => void
  // Set for a visitor without a wallet, in place of `account`.
  guest?: GuestAccess
  // Fades the workspace in. Off where the page fades in as a whole.
  enter?: boolean
  // Told once the saved chats are listed, so a skeleton can stay over the
  // workspace until then; told false on unmount.
  onReadyChange?: (ready: boolean) => void
}

export default function Workspace({ description, inferenceConnected, getAccessToken, account, chatDisabledReason, history, defaultModel, outOfCredit, creditLoading, initialPrompt, onInitialPromptHandled, onTopUp, onReplyDone, chatId: urlChatId, onOpenChat, guest, enter = true, onReadyChange }: WorkspaceProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const exitAnimationsRef = useRef<Animation[]>([])
  const exitingRef = useRef(false)
  const [exiting, setExiting] = useState(false)
  const defaultModelRef = useRef(defaultModel)
  defaultModelRef.current = defaultModel
  // The chat being loaded from history, if any.
  const targetChatRef = useRef<string | null>(null)
  const loadTokenRef = useRef(0)
  const onOpenChatRef = useRef(onOpenChat)
  onOpenChatRef.current = onOpenChat
  const urlChatIdRef = useRef(urlChatId)
  urlChatIdRef.current = urlChatId
  // A chat opened from its URL starts loading once history is ready.
  const [loadingChat, setLoadingChat] = useState(() => Boolean(onOpenChat && history && urlChatId))
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [attachError, setAttachError] = useState<string | null>(null)
  // Prepared files in the composer, by attachment ID, until they're sent.
  const preparedRef = useRef(new Map<string, AttachmentFilePart>())
  // The chat on screen. Other chats keep replying in the background.
  const shownRef = useRef<ChatSession | null>(null)
  const historyRef = useRef(history)
  historyRef.current = history
  const openChatRef = useRef<((chatId: string) => void) | null>(null)
  // Toasts for replies that finished in the background, by chat ID.
  const replyToastsRef = useRef(new Map<string, string>())
  const closeReplyToast = (chatId: string) => {
    const toastId = replyToastsRef.current.get(chatId)
    if (!toastId) return
    toast.close(toastId)
    replyToastsRef.current.delete(chatId)
  }
  const guestMode = Boolean(guest)
  const sessions = useChatSessions({
    history,
    getAccessToken,
    maxOutputTokens: guest ? GUEST_MAX_OUTPUT_TOKENS : undefined,
    onResponse: guest?.onResponse,
    isShown: chatId => shownRef.current?.id === chatId,
    // A new chat gets its URL once it's saved, replacing the new chat's. Not
    // if another chat has been opened since, or is being opened.
    onSaved: chatId => {
      if (shownRef.current?.id !== chatId || targetChatRef.current !== null || urlChatIdRef.current === chatId) return
      onOpenChatRef.current?.(chatId, true)
    },
    // A reply that finishes in another chat says so, with a way to open it.
    // The title is shown only on this screen.
    onReplyFinished: (chatId, outcome) => {
      closeReplyToast(chatId)
      const title = historyRef.current?.sections.flatMap(section => section.chats).find(chat => chat.id === chatId)?.title
      const toastId = toast.add({
        type: outcome === 'done' ? 'success' : 'error',
        title: outcome === 'done' ? 'Reply ready' : 'Reply failed',
        description: title && title !== '…' ? title : 'In a chat you left.',
        actionProps: {
          children: 'Open',
          onClick: () => {
            closeReplyToast(chatId)
            openChatRef.current?.(chatId)
          },
        },
      })
      replyToastsRef.current.set(chatId, toastId)
    },
    onReplyDone: () => onReplyDone?.(),
  })
  const [shown, setShown] = useState(() => sessions.create(crypto.randomUUID()))
  shownRef.current = shown
  useEffect(() => { sessions.retain(shownRef.current!) }, [sessions.retain])
  const activeChatId = shown.saved ? shown.id : null
  const timing = sessions.timing(shown.id)
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    chat: shown.chat,
    // Batch streamed chunks into one render per 50ms. Rendering every chunk
    // of a fast model can exceed React's nested update limit.
    throttle: 50,
  })
  const [composerKey, setComposerKey] = useState(0)
  // Fixed at mount, so the composer keeps it if it can't be sent.
  const [initialDraft] = useState(() => initialPrompt?.trim() ?? '')
  const initialPromptHandledRef = useRef(false)
  const { resolvedTheme } = useTheme()
  // The models that can be chosen.
  const [models, setModels] = useState<Awaited<ReturnType<typeof getModels>>['models']>([])
  // Shown to visitors, locked, so they can see what connecting a wallet unlocks.
  const [lockedModels, setLockedModels] = useState<typeof models>([])
  const composerModels = useMemo(() => [
    ...models.map(model => ({
      ...model,
      // Free messages can't include images, whatever the model reads.
      tag: [model.privacy, ...(model.acceptsImages && !guestMode ? ['Images'] : [])].join(' · '),
      icon: <ModelProviderIcon modelId={model.key} />,
    })),
    ...lockedModels.map(model => ({
      ...model,
      locked: true,
      icon: <ModelProviderIcon modelId={model.key} />,
    })),
  ], [models, lockedModels, guestMode])
  const [selectedModel, setSelectedModel] = useState('')
  const [appDefaultModel, setAppDefaultModel] = useState('')
  const [reasoningSelections, setReasoningSelections] = useState<Record<string, ReasoningValue>>({})
  const [modelsLoading, setModelsLoading] = useState(true)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [modelsRetry, setModelsRetry] = useState(0)
  const busy = status === 'submitted' || status === 'streaming'
  // Replies streaming in other chats count toward the limit too.
  const atReplyLimit = !busy && sessions.running.size >= MAX_RUNNING_REPLIES
  const lastMessage = messages.at(-1)
  const waitingForText = busy && (
    lastMessage?.role !== 'assistant' ||
    !lastMessage.parts.some(part => part.type === 'text' && part.text.trim())
  )
  // The reply's own thought line shows progress while the model thinks.
  const thinking = waitingForText && lastMessage?.role === 'assistant' &&
    lastMessage.parts.some(part => part.type === 'reasoning' && part.text.trim())

  useEffect(() => () => {
    exitAnimationsRef.current.forEach(animation => animation.cancel())
  }, [])

  // Their chats' replies have stopped, and may belong to locked history.
  useEffect(() => {
    const replyToasts = replyToastsRef.current
    return () => replyToasts.forEach(toastId => toast.close(toastId))
  }, [])

  useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: useCallback<ShouldBlockFn>(async ({ current, next }) => {
      if (exitingRef.current) return true
      if (current.routeId === next.routeId || next.routeId !== '/') return false
      const page = pageRef.current
      if (!page || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false

      exitingRef.current = true
      setExiting(true)
      // Fade the content into the shared background before the route unmounts.
      exitAnimationsRef.current = Array.from(page.children).map(child => child.animate(
        [{ opacity: getComputedStyle(child).opacity }, { opacity: 0 }],
        { duration: 300, easing: 'ease-out', fill: 'forwards' },
      ))
      await Promise.allSettled(exitAnimationsRef.current.map(animation => animation.finished))
      return false
    }, []),
  })

  useEffect(() => {
    let cancelled = false
    setModelsLoading(true)
    setModelsError(null)
    void getModels().then(catalog => {
      if (cancelled) return
      // Visitors only see the models offered for free messages.
      const offered = guestMode ? catalog.models.filter(model => model.guestAllowed) : catalog.models
      // Visitors start on the cheapest, unless the app default is offered.
      const cheapest = offered.reduce<typeof offered[number] | undefined>((best, model) =>
        !best || model.inputPrice + model.outputPrice < best.inputPrice + best.outputPrice ? model : best, undefined)
      const fallback = offeredModel(offered, catalog.defaultModel) ?? (guestMode ? cheapest : offered[0])?.key ?? ''
      setModelsError(catalog.error ?? (offered.length ? null : 'Free messages aren’t available right now. Connect your wallet to chat.'))
      setModels(offered)
      setLockedModels(guestMode ? catalog.models.filter(model => !model.guestAllowed) : [])
      setAppDefaultModel(fallback)
      // The shown chat's last model, else the current choice, else the default.
      setSelectedModel(current => offeredModel(
        offered,
        chatModel(shownRef.current!.chat.messages),
        current,
        defaultModelRef.current,
      ) ?? fallback)
    }).catch(() => {
      if (!cancelled) setModelsError('Unable to load models. Please retry.')
    }).finally(() => {
      if (!cancelled) setModelsLoading(false)
    })
    return () => { cancelled = true }
  }, [modelsRetry, guestMode])

  // Each chat opens on the model it last used. A new chat, or one whose model
  // is no longer offered or was saved before models were recorded, opens on
  // the default. Before the catalog loads, its own effect picks the model.
  useEffect(() => {
    if (!models.length) return
    setSelectedModel(offeredModel(models, chatModel(shown.chat.messages), defaultModelRef.current) ?? appDefaultModel)
  }, [shown])

  // A default saved from settings applies to the composer straight away.
  const appliedDefaultRef = useRef(defaultModel)
  useEffect(() => {
    if (defaultModel === appliedDefaultRef.current) return
    appliedDefaultRef.current = defaultModel
    const preferred = defaultModel || appDefaultModel
    if (models.some(model => model.key === preferred)) setSelectedModel(preferred)
  }, [defaultModel, appDefaultModel, models])

  // /api/chat answers 402 when the credit can't cover the reply's worst case.
  const creditError = APICallError.isInstance(error) && error.statusCode === 402
  const selected = models.find(model => model.key === selectedModel)
  // Free messages use each model's own reasoning setting.
  const reasoning = guest ? undefined : selected?.reasoning
  const selectedReasoning = reasoning
    ? reasoning.options.find(option => option.value === reasoningSelections[selectedModel])
      ?? reasoning.options.find(option => option.value === reasoning.defaultValue)
    : undefined
  const efforts = reasoning?.options.map(option => option.label) ?? NO_EFFORTS
  const requestOptionsFor = (modelKey: string, label?: string) => {
    const model = models.find(model => model.key === modelKey)
    const control = guest ? undefined : model?.reasoning
    const option = control
      ? control.options.find(option => label !== undefined
        ? option.label === label : option.value === reasoningSelections[modelKey])
        ?? control.options.find(option => option.value === control.defaultValue)
      : undefined
    return {
      model: modelKey,
      ...(option ? { effort: option.value } : {}),
    }
  }
  // Every image in the chat is sent again with each message.
  const chatImages = useMemo(() => messages.reduce((total, message) => total + message.parts.filter(isImagePart).length, 0), [messages])
  const imagesUnsupported = chatImages > 0 && selected !== undefined && !selected.acceptsImages
  // Visitors send one free message at a time, so the count stays accurate.
  const guestBlocked = guest !== undefined && (guest.messagesLeft <= 0 || sessions.running.size > 0)
  const canSend = !chatDisabledReason && !outOfCredit && !loadingChat && inferenceConnected && !modelsLoading && !modelsError && Boolean(selectedModel) && !imagesUnsupported && !atReplyLimit && !guestBlocked
  // The server refuses longer free messages; they're kept in the composer.
  const tooLongForGuest = (text: string) => guest !== undefined && textEncoder.encode(text).length > GUEST_MAX_MESSAGE_BYTES
  // A 401 on a free message means they've run out, which the card below says.
  const guestLimitError = guest !== undefined && APICallError.isInstance(error) && error.statusCode === 401
  const requestOptions = requestOptionsFor(selectedModel)
  // While synced history is unlocked, a new chat can be kept on this device
  // instead. The choice is fixed once its first message is sent.
  const choosesStorage = Boolean(history?.isSynced(null)) && !shown.saved && messages.length === 0

  // Sends the initial prompt once the models and balance have loaded. If
  // sending isn't possible, it stays in the composer for the user to send.
  useEffect(() => {
    if (!initialDraft || initialPromptHandledRef.current || modelsLoading || creditLoading) return
    initialPromptHandledRef.current = true
    onInitialPromptHandled?.()
    if (!canSend || messages.length > 0 || tooLongForGuest(initialDraft)) return
    void sendMessage({ text: initialDraft, metadata: { model: selectedModel } }, { body: requestOptions })
    // Remount the composer so it no longer shows the sent prompt.
    setComposerKey(key => key + 1)
  })

  // Prepares files for the composer. Images are only accepted while the
  // selected model can read them.
  const attachFiles = async (files: File[], current: PromptBarAttachment[]) => {
    setAttachError(null)
    const room = MAX_ATTACHMENTS_PER_MESSAGE - current.length
    if (files.length > room) setAttachError(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files to a message.`)
    const results = await Promise.allSettled(files.slice(0, Math.max(0, room)).map(file =>
      prepareAttachment(file, { allowImages: selected?.acceptsImages ?? false })))
    const failure = results.find(result => result.status === 'rejected')
    if (failure) {
      setAttachError(failure.reason instanceof AttachmentError ? failure.reason.message : 'A file couldn’t be attached. Please retry.')
    }
    return results.flatMap(result => {
      if (result.status === 'rejected') return []
      const id = crypto.randomUUID()
      preparedRef.current.set(id, result.value)
      return [{ id, name: result.value.filename ?? 'Untitled', mediaType: result.value.mediaType, url: result.value.url }]
    })
  }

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
    setAttachError(null)
    preparedRef.current.clear()
    setComposerKey(key => key + 1)
    closeReplyToast(next.id)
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
    closeReplyToast(chatId)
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

  const onReadyChangeRef = useRef(onReadyChange)
  onReadyChangeRef.current = onReadyChange
  useEffect(() => { onReadyChangeRef.current?.(history?.ready ?? true) }, [history?.ready])
  useEffect(() => () => onReadyChangeRef.current?.(false), [])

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

  return (
    <SidebarProvider ref={pageRef} inert={exiting} aria-busy={exiting} className={`${enter ? 'chat-enter ' : ''}h-dvh bg-background text-foreground`}>
      <ChatSidebar
        sections={history?.sections ?? NO_HISTORY}
        activeChatId={activeChatId}
        account={account}
        onConnectWallet={guest?.onConnectWallet}
        newChatDisabled={messages.length === 0 && activeChatId === null && !loadingChat && !urlChatId}
        runningChatIds={sessions.running}
        replyOutcomes={sessions.outcomes}
        onNewChat={startNewChat}
        onSelectChat={openChat}
        onDeleteChat={history ? chatId => { void deleteChat(chatId) } : undefined}
        onMoveChat={history?.move ? (chatId, to) => { void moveChat(chatId, to) } : undefined}
        movingChatIds={history?.moving}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-background">
        <WorkspaceHeader />

        {messages.length === 0 && loadingChat ? (
          <div className="flex-1" aria-busy />
        ) : messages.length === 0 ? (
          <EmptyChat description={description} />
        ) : (
          <MessageScrollerProvider key={composerKey} autoScroll>
            <MessageScroller className="flex-1">
              <MessageScrollerViewport aria-label="Conversation">
                <MessageScrollerContent className="mx-auto max-w-3xl px-5 py-8 sm:px-8" aria-busy={busy}>
                  {messages.map(message => {
                    const text = message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('')
                    const reasoning = message.parts.flatMap(part => part.type === 'reasoning' && part.text.trim() ? [part.text.trim()] : []).join('\n\n')
                    const files = message.role === 'user' ? message.parts.filter(isAttachmentPart) : []
                    if (!text && !reasoning && !files.length) return null
                    const reasoningLive = thinking && message.id === lastMessage?.id
                    const reasoningTime = timing?.reasoning.get(message.id)
                    const reasoningSeconds = reasoningTime?.endedAt !== undefined ? (reasoningTime.endedAt - reasoningTime.startedAt) / 1000 : undefined
                    return (
                      <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={message.role === 'user'}>
                        <article className={message.role === 'user' ? 'ml-auto min-w-0 max-w-[90%] rounded-2xl bg-accent px-5 py-4' : 'min-w-0 px-1'}>
                          {message.role !== 'user' && (
                            <p className="mb-2 text-xs font-medium text-muted-foreground/75">Tacendo</p>
                          )}
                          {reasoning && (
                            <ThoughtLine
                              working={reasoningLive}
                              labels={THINKING_LABELS}
                              glyph="none"
                              startedAt={reasoningTime?.startedAt}
                              elapsed={reasoningLive ? undefined : reasoningSeconds}
                              // How long the model thought isn't saved with the chat.
                              showTimer={reasoningLive || reasoningSeconds !== undefined}
                              fontSize={14}
                              color="var(--muted-foreground)"
                              shimmerColor="var(--brand)"
                              className={text ? 'mb-3' : undefined}
                            >
                              {/* Reversed while live so the newest reasoning stays in view. */}
                              <div className={`max-h-64 overflow-y-auto ${reasoningLive ? 'flex flex-col-reverse' : ''}`}>
                                <p className="whitespace-pre-wrap break-words leading-relaxed">{reasoning}</p>
                              </div>
                            </ThoughtLine>
                          )}
                          <MessageAttachments files={files} className={text ? 'mb-3' : undefined} />
                          {text && <MessageMarkdown text={text} />}
                          {message.role === 'assistant' && receiptStatus(message) === 'unverified' && (
                            <p role="status" className="mt-3 text-xs text-amber-700 dark:text-amber-200">
                              This reply’s receipt couldn’t be verified, so it may not have been served privately.
                            </p>
                          )}
                        </article>
                      </MessageScrollerItem>
                    )
                  })}
                  {busy && !thinking && (
                    <MessageScrollerItem messageId="reply-progress" className="px-1">
                      <ThoughtLine
                        working={busy}
                        label={waitingForText ? 'Working on your reply…' : 'Writing your reply…'}
                        startedAt={timing?.replyStartedAt}
                        collapsible={false}
                        glyph="none"
                        fontSize={14}
                        color="var(--muted-foreground)"
                        shimmerColor="var(--brand)"
                      />
                    </MessageScrollerItem>
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
            </MessageScroller>
          </MessageScrollerProvider>
        )}

        <footer className="mx-auto w-full max-w-3xl shrink-0 px-5 pt-3 pb-5 sm:px-8">
          {modelsError && (
            <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-200">
              <p>{modelsError}</p>
              <button
                type="button"
                disabled={modelsLoading || busy}
                onClick={() => setModelsRetry(value => value + 1)}
                className="shrink-0 rounded-md px-2 py-1 underline underline-offset-4 disabled:opacity-40"
              >Retry</button>
            </div>
          )}
          {(historyError ?? shown.saveError) && (
            <p role="alert" className="mb-3 text-center text-sm text-red-700 dark:text-red-200">{historyError ?? shown.saveError}</p>
          )}
          {attachError && (
            <p role="alert" className="mb-3 text-center text-sm text-red-700 dark:text-red-200">{attachError}</p>
          )}
          {imagesUnsupported && (
            <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">
              This chat includes images, which {selected?.name} can’t read. Choose a model marked Images, or start a new chat.
            </p>
          )}
          {atReplyLimit && (
            <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">
              You can have up to {MAX_RUNNING_REPLIES} replies running at once. Send this once one finishes.
            </p>
          )}
          {chatDisabledReason && (
            <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">{chatDisabledReason}</p>
          )}
          {!chatDisabledReason && outOfCredit && !creditError && (
            <div role="status" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
              <p>You’re out of credit. Top up to keep chatting.</p>
              {onTopUp && (
                <button type="button" onClick={onTopUp} className="shrink-0 rounded-md px-2 py-1 font-medium underline underline-offset-4">Top up</button>
              )}
            </div>
          )}
          {!chatDisabledReason && !inferenceConnected && (
            <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">Chat is not connected yet. Please try again later.</p>
          )}
          {error && !guestLimitError && (
            <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
              <p>
                {/* Other replies hold their worst-case cost until they finish. */}
                {creditError && sessions.running.size > 0
                  ? 'Your other replies are holding credit until they finish. Retry once they’re done, or top up.'
                  : error.message || 'Unable to connect. Please retry.'}
              </p>
              <div className="flex shrink-0 items-center gap-1">
                {creditError && onTopUp && (
                  <button type="button" onClick={onTopUp} className="rounded-md px-2 py-1 font-medium underline underline-offset-4">Top up</button>
                )}
                <button type="button" disabled={busy || !canSend} onClick={() => {
                  void regenerate({ body: requestOptions })
                }} className="rounded-md px-2 py-1 font-medium underline underline-offset-4 disabled:opacity-40">Retry</button>
              </div>
            </div>
          )}
          {guest && guest.messagesLeft > 0 && (
            <p role="status" className="mb-3 text-center text-xs text-muted-foreground">
              {guest.messagesLeft} free {guest.messagesLeft === 1 ? 'message' : 'messages'} left.{' '}
              <button type="button" onClick={guest.onConnectWallet} className="font-medium text-foreground underline underline-offset-4">Connect your wallet</button>
              {' '}for every model, files and images.
            </p>
          )}
          {/* Sits in the gap above the composer, opposite its lock. */}
          {choosesStorage && history && (
            <div className="relative h-0">
              <label className="absolute top-1.5 left-3 flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={!history.isSynced(shown.id)}
                  onChange={event => history.keepOnDevice(shown.id, event.target.checked)}
                  className="size-3.5 accent-brand"
                />
                Keep this chat on this device only
              </label>
            </div>
          )}
          {guest && guest.messagesLeft <= 0 && !busy ? (
            <div role="status" className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-secondary px-6 py-5 text-center sm:flex-row sm:justify-between sm:text-left">
              <div>
                <p className="font-medium">Connect your wallet to continue</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  You’re out of free messages. Your chats on this device come with you.
                </p>
              </div>
              <button
                type="button"
                onClick={guest.onConnectWallet}
                className="h-10 shrink-0 rounded-full bg-brand px-5 text-sm font-medium text-brand-foreground transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring active:translate-y-px"
              >Connect wallet</button>
            </div>
          ) : (
            <PromptBar
              key={composerKey}
              defaultDraft={composerKey === 0 ? initialDraft : undefined}
              width={704}
              background="var(--secondary)"
              color="var(--foreground)"
              menuBackground="var(--composer-menu)"
              // The spark canvas can't read CSS variables.
              sparkColor={canvasColors[resolvedTheme].brand}
              placeholder="Ask anything…"
              sources={[]}
              commands={[]}
              models={composerModels}
              modelsLoading={modelsLoading}
              selectedModel={selectedModel}
              onModelChange={setSelectedModel}
              lockedLabel="Connect wallet"
              efforts={efforts}
              reasoningAutomatic={Boolean(selected?.reasons && !reasoning)}
              selectedEffort={selectedReasoning?.label}
              onEffortChange={label => {
                const option = reasoning?.options.find(option => option.label === label)
                if (option) setReasoningSelections(current => ({ ...current, [selectedModel]: option.value }))
              }}
              busy={busy}
              thinking={waitingForText}
              sendDisabled={!canSend}
              onStop={() => { void stop() }}
              // Free messages are text only.
              onAttachFiles={guest ? undefined : attachFiles}
              accept={attachmentAccept({ allowImages: selected?.acceptsImages ?? false })}
              attachLabel={selected?.acceptsImages ? 'Attach images or files' : 'Attach text files'}
              onSend={(text, detail) => {
                const files = detail.attachments.flatMap(attachment => {
                  const file = preparedRef.current.get(attachment.id)
                  return file ? [file] : []
                })
                if ((!text.trim() && !files.length) || busy || !canSend || !detail.model) return false
                if (tooLongForGuest(text)) {
                  setAttachError('Free messages are limited to a few paragraphs. Shorten it, or connect your wallet to send more.')
                  return false
                }
                const newImages = files.filter(isImagePart).length
                if (newImages && !models.find(model => model.key === detail.model?.key)?.acceptsImages) {
                  setAttachError(`${detail.model.name} can’t read images. Choose a model marked Images, or remove them.`)
                  return false
                }
                if (chatImages + newImages > MAX_IMAGES_PER_CHAT) {
                  setAttachError(`A chat can include up to ${MAX_IMAGES_PER_CHAT} images. Start a new chat to send more.`)
                  return false
                }
                setAttachError(null)
                detail.attachments.forEach(attachment => preparedRef.current.delete(attachment.id))
                // Recorded with the message, so the chat reopens on this model.
                const metadata = { model: detail.model.key }
                void sendMessage(text.trim() ? { text, files, metadata } : { files, metadata }, {
                  body: requestOptionsFor(detail.model.key, detail.effort),
                })
              }}
            />
          )}
          <p className="mt-3 text-center text-xs text-muted-foreground/75">
            {!history
              ? 'Chats aren’t saved. Refreshing clears this conversation.'
              : history.isSynced(shown.id)
                ? 'This chat is encrypted in your browser and synced to your devices. Messages still pass through our server to reach the model.'
                : 'This chat is saved on this device only. Messages still pass through our server to reach the model.'}
          </p>
          {selected?.privacy === 'Incognito' && (
            <p role="status" className="mt-1.5 text-center text-xs text-muted-foreground/75">
              Incognito: the model provider receives this conversation and its attachments.
              Inference runs outside a TEE.
            </p>
          )}
          <p className="mt-2 text-center text-xs text-muted-foreground/75">
            AI can make mistakes. Check important information.
          </p>
        </footer>
      </SidebarInset>
    </SidebarProvider>
  )
}

function WorkspaceHeader() {
  const { isMobile, state } = useSidebar()
  return (
    <header className="flex h-15 shrink-0 items-center gap-3 border-b border-border/50 px-4 sm:px-6">
      <SidebarTrigger className="text-muted-foreground hover:bg-accent hover:text-foreground" />
      {(isMobile || state === 'collapsed') && (
        <Link to="/" className="flex shrink-0 items-center gap-2 font-heading text-lg font-medium tracking-tight">
          <TacendoMark />
          <span>Tacendo</span>
        </Link>
      )}
    </header>
  )
}

function EmptyChat({ description }: { description: string }) {
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
      <p className="mb-4 text-xs tracking-[0.2em] text-muted-foreground/75 uppercase">A fresh conversation</p>
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">What’s on your mind?</h1>
      <p className="mt-4 text-muted-foreground">{description}</p>
    </div>
  )
}

const LOADING_SECTIONS: ChatSection[] = [{ id: 'loading', label: 'Recent', chats: [], emptyText: '' }]
const noop = () => {}

// Covers the workspace, in the same layout, while the session and saved chats
// load, so /chat appears straight away and nothing moves when it's removed.
export function WorkspaceSkeleton({ description, chatOpen }: { description: string, chatOpen?: boolean }) {
  const { resolvedTheme } = useTheme()
  return (
    <SidebarProvider aria-busy className="fixed inset-0 z-30 h-dvh bg-background text-foreground">
      <ChatSidebar
        sections={LOADING_SECTIONS}
        activeChatId={null}
        newChatDisabled
        onNewChat={noop}
        onSelectChat={noop}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-background">
        <WorkspaceHeader />
        {chatOpen ? <div className="flex-1" /> : <EmptyChat description={description} />}
        <footer className="mx-auto w-full max-w-3xl shrink-0 px-5 pt-3 pb-5 sm:px-8">
          <PromptBar
            width={704}
            background="var(--secondary)"
            color="var(--foreground)"
            menuBackground="var(--composer-menu)"
            sparkColor={canvasColors[resolvedTheme].brand}
            placeholder="Ask anything…"
            sources={[]}
            commands={[]}
            modelsLoading
            sendDisabled
          />
          {/* Holds the place of the storage note, which depends on the account. */}
          <p className="mt-3 text-center text-xs" aria-hidden>&nbsp;</p>
          <p className="mt-2 text-center text-xs text-muted-foreground/75">
            AI can make mistakes. Check important information.
          </p>
        </footer>
      </SidebarInset>
    </SidebarProvider>
  )
}
