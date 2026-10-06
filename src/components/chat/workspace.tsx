import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { APICallError, DefaultChatTransport } from 'ai'
import { Link, useBlocker, type ShouldBlockFn } from '@tanstack/react-router'
import TacendoMark from '../ui/tacendoMark'
import LegalLinks from '../ui/legalLinks'
import PromptBar, { type PromptBarAttachment } from './promptBar'
import ModelProviderIcon from './modelProviderIcon'
import MessageMarkdown from './messageMarkdown'
import MessageAttachments from './messageAttachments'
import ThoughtLine from './thoughtLine'
import ChatSidebar, { type ChatSection } from '../sidebar/chatSidebar'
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
import { canvasColors } from '../../lib/theme'
import { getModels } from '../../functions/models'
import type { WorkspaceHistory } from '../../hooks/useWorkspaceHistory'
import { ChatNotFoundError } from '../../lib/historyMessages'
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

// Without history (preview mode), chats live only in memory.
const NO_HISTORY: ChatSection[] = [{ id: 'none', label: 'Recent', chats: [], emptyText: 'No recent chats yet.', receivesNewChats: true }]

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
  // The chat in the URL, when chats have URLs. The workspace follows it,
  // including back and forward.
  chatId?: string
  // Puts a chat (or, for null, a new chat) in the URL. Without it, chats are
  // switched in place.
  onOpenChat?: (chatId: string | null, replace?: boolean) => void
}

export default function Workspace({ description, inferenceConnected, getAccessToken, account, chatDisabledReason, history, defaultModel, outOfCredit, creditLoading, initialPrompt, onInitialPromptHandled, onTopUp, chatId: urlChatId, onOpenChat }: WorkspaceProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const exitAnimationsRef = useRef<Animation[]>([])
  const exitingRef = useRef(false)
  const [exiting, setExiting] = useState(false)
  const historyRef = useRef(history)
  historyRef.current = history
  const defaultModelRef = useRef(defaultModel)
  defaultModelRef.current = defaultModel
  // The chat being saved to; set when its first message is saved.
  const chatIdRef = useRef<string | null>(null)
  // The chat shown or being loaded; null for a new chat.
  const targetChatRef = useRef<string | null>(null)
  const loadTokenRef = useRef(0)
  const onOpenChatRef = useRef(onOpenChat)
  onOpenChatRef.current = onOpenChat
  const urlChatIdRef = useRef(urlChatId)
  urlChatIdRef.current = urlChatId
  const [activeChatId, setActiveChatId] = useState<string | null>(null)
  // A chat opened from its URL starts loading once history is ready.
  const [loadingChat, setLoadingChat] = useState(() => Boolean(onOpenChat && history && urlChatId))
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [attachError, setAttachError] = useState<string | null>(null)
  // Prepared files in the composer, by attachment ID, until they're sent.
  const preparedRef = useRef(new Map<string, AttachmentFilePart>())
  const [transport] = useState(() => new DefaultChatTransport({
    api: '/api/chat',
    // Fetch per request so Privy can refresh an expiring token.
    headers: async (): Promise<Record<string, string>> => {
      const token = await getAccessToken()
      return token ? { Authorization: `Bearer ${token}` } : {}
    },
    // Save the prompt (encrypted) before it's sent, so nothing is sent that
    // isn't in history. A failed save fails the request instead.
    prepareSendMessagesRequest: async ({ id, messages, body, trigger, messageId }) => {
      const current = historyRef.current
      if (current) {
        if (!chatIdRef.current) targetChatRef.current = chatIdRef.current = crypto.randomUUID()
        const chatId = chatIdRef.current
        try {
          await current.sync(chatId, messages)
        } catch {
          throw new Error('Your message couldn’t be saved, so it wasn’t sent. Please retry.')
        }
        setActiveChatId(chatId)
        // A new chat gets its URL once it's saved, replacing the new chat's.
        if (chatId !== urlChatIdRef.current) onOpenChatRef.current?.(chatId, true)
      }
      // Reasoning is only shown; the server replays text alone, so it isn't sent back.
      const outgoing = messages.map(message => ({ ...message, parts: message.parts.filter(part => part.type !== 'reasoning') }))
      return { body: { ...body, id, messages: outgoing, trigger, messageId } }
    },
  }))
  const { messages, sendMessage, status, error, stop, regenerate, setMessages, clearError } = useChat({
    transport,
    // Batch streamed chunks into one render per 50ms. Rendering every chunk
    // of a fast model can exceed React's nested update limit.
    throttle: 50,
    // Save the reply once it finishes, including a stopped partial reply.
    // Failed saves are retried with the next message.
    onFinish: ({ messages, isError }) => {
      const chatId = chatIdRef.current
      if (isError || !chatId || !historyRef.current) return
      historyRef.current.sync(chatId, messages).then(
        () => setHistoryError(null),
        () => setHistoryError('This reply couldn’t be saved yet. It will be saved when you send your next message in this chat.'),
      )
    },
  })
  const [composerKey, setComposerKey] = useState(0)
  // Fixed at mount, so the composer keeps it if it can't be sent.
  const [initialDraft] = useState(() => initialPrompt?.trim() ?? '')
  const initialPromptHandledRef = useRef(false)
  const { resolvedTheme } = useTheme()
  const [models, setModels] = useState<Awaited<ReturnType<typeof getModels>>['models']>([])
  const composerModels = useMemo(() => models.map(model => ({
    ...model,
    tag: [model.privacy, ...(model.acceptsImages ? ['Images'] : [])].join(' · '),
    icon: <ModelProviderIcon modelId={model.key} />,
  })), [models])
  const [selectedModel, setSelectedModel] = useState('')
  const [appDefaultModel, setAppDefaultModel] = useState('')
  const [reasoningSelections, setReasoningSelections] = useState<Record<string, ReasoningValue>>({})
  const [modelsLoading, setModelsLoading] = useState(true)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [modelsRetry, setModelsRetry] = useState(0)
  const busy = status === 'submitted' || status === 'streaming'
  const busyRef = useRef(busy)
  busyRef.current = busy
  const lastMessage = messages.at(-1)
  const waitingForText = busy && (
    lastMessage?.role !== 'assistant' ||
    !lastMessage.parts.some(part => part.type === 'text' && part.text.trim())
  )
  // The reply's own thought line shows progress while the model thinks.
  const thinking = waitingForText && lastMessage?.role === 'assistant' &&
    lastMessage.parts.some(part => part.type === 'reasoning' && part.text.trim())

  useEffect(() => () => { void stop() }, [stop])

  useEffect(() => () => {
    exitAnimationsRef.current.forEach(animation => animation.cancel())
  }, [])

  useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: useCallback<ShouldBlockFn>(async ({ current, next }) => {
      if (exitingRef.current) return true
      // Chats can't be switched during a reply, including with back and forward.
      if (busyRef.current && onOpenChatRef.current && (next.routeId === '/chat/' || next.routeId === '/chat/$chatId')) {
        const nextChatId = (next.params as { chatId?: string }).chatId ?? null
        if (nextChatId !== targetChatRef.current) return true
      }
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
      setModelsError(catalog.error)
      setModels(catalog.models)
      setAppDefaultModel(catalog.defaultModel)
      setSelectedModel(current => {
        if (catalog.models.some(model => model.key === current)) return current
        const preferred = defaultModelRef.current
        return preferred && catalog.models.some(model => model.key === preferred) ? preferred : catalog.defaultModel
      })
    }).catch(() => {
      if (!cancelled) setModelsError('Unable to load models. Please retry.')
    }).finally(() => {
      if (!cancelled) setModelsLoading(false)
    })
    return () => { cancelled = true }
  }, [modelsRetry])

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
  const reasoning = selected?.reasoning
  const selectedReasoning = reasoning
    ? reasoning.options.find(option => option.value === reasoningSelections[selectedModel])
      ?? reasoning.options.find(option => option.value === reasoning.defaultValue)
    : undefined
  const efforts = reasoning?.options.map(option => option.label) ?? NO_EFFORTS
  const requestOptionsFor = (modelKey: string, label?: string) => {
    const model = models.find(model => model.key === modelKey)
    const control = model?.reasoning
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
  const canSend = !chatDisabledReason && !outOfCredit && !loadingChat && inferenceConnected && !modelsLoading && !modelsError && Boolean(selectedModel) && !imagesUnsupported
  const requestOptions = requestOptionsFor(selectedModel)

  // Sends the initial prompt once the models and balance have loaded. If
  // sending isn't possible, it stays in the composer for the user to send.
  useEffect(() => {
    if (!initialDraft || initialPromptHandledRef.current || modelsLoading || creditLoading) return
    initialPromptHandledRef.current = true
    onInitialPromptHandled?.()
    if (!canSend || messages.length > 0) return
    void sendMessage({ text: initialDraft }, { body: requestOptions })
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

  const newChat = () => {
    if (busy) return
    loadTokenRef.current++
    chatIdRef.current = null
    targetChatRef.current = null
    setMessages([])
    setActiveChatId(null)
    setLoadingChat(false)
    setHistoryError(null)
    setAttachError(null)
    preparedRef.current.clear()
    clearError()
    setComposerKey(key => key + 1)
  }

  const selectChat = async (chatId: string) => {
    if (busy || !history || chatId === targetChatRef.current) return
    targetChatRef.current = chatId
    const token = ++loadTokenRef.current
    setLoadingChat(true)
    setHistoryError(null)
    try {
      const loaded = await history.load(chatId)
      if (token !== loadTokenRef.current) return
      chatIdRef.current = chatId
      setMessages(loaded)
      setActiveChatId(chatId)
      setAttachError(null)
      preparedRef.current.clear()
      clearError()
      setComposerKey(key => key + 1)
    } catch (error) {
      if (token !== loadTokenRef.current) return
      // Still showing the previous chat, so selecting this one again retries.
      targetChatRef.current = chatIdRef.current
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
    if (busy || !history) return
    try {
      await history.remove(chatId)
      if (chatId === chatIdRef.current || chatId === targetChatRef.current) {
        newChat()
        onOpenChat?.(null, true)
      }
    } catch {
      setHistoryError('This chat couldn’t be deleted. Please retry.')
    }
  }

  // Follows the URL. Waits until history can tell a chat on this device from
  // a synced one. A URL that fails to load is left as is, so unlocking synced
  // chats can open it.
  const historyReady = history?.ready ?? false
  useEffect(() => {
    if (!onOpenChat || !historyReady) return
    const chatId = urlChatId ?? null
    if (chatId === targetChatRef.current) return
    if (chatId) void selectChat(chatId)
    else newChat()
  }, [urlChatId, historyReady])

  // Called directly as well as through the URL, which may not change (e.g.
  // retrying a chat that failed to load).
  const openChat = (chatId: string) => {
    void selectChat(chatId)
    onOpenChat?.(chatId)
  }

  const startNewChat = () => {
    newChat()
    onOpenChat?.(null)
  }

  return (
    <SidebarProvider ref={pageRef} inert={exiting} aria-busy={exiting} className="chat-enter h-dvh bg-background text-foreground">
      <ChatSidebar
        sections={history?.sections ?? NO_HISTORY}
        activeChatId={activeChatId}
        account={account}
        newChatDisabled={busy || (messages.length === 0 && activeChatId === null && !loadingChat && !urlChatId)}
        chatsDisabled={busy}
        onNewChat={startNewChat}
        onSelectChat={openChat}
        onDeleteChat={history ? chatId => { void deleteChat(chatId) } : undefined}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-background">
        <WorkspaceHeader />

        {messages.length === 0 && loadingChat ? (
          <div className="flex-1" aria-busy />
        ) : messages.length === 0 ? (
          <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
            <p className="mb-4 text-xs tracking-[0.2em] text-muted-foreground/75 uppercase">A fresh conversation</p>
            <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">What’s on your mind?</h1>
            <p className="mt-4 text-muted-foreground">{description}</p>
          </div>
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
                    return (
                      <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={message.role === 'user'}>
                        <article className={message.role === 'user' ? 'ml-auto min-w-0 max-w-[90%] rounded-2xl bg-accent px-5 py-4' : 'min-w-0 px-1'}>
                          {message.role !== 'user' && (
                            <p className="mb-2 text-xs font-medium text-muted-foreground/75">Tacendo</p>
                          )}
                          {reasoning && (
                            <ThoughtLine
                              working={reasoningLive}
                              label="Thinking…"
                              fontSize={14}
                              color="var(--muted-foreground)"
                              glyphColor="var(--brand)"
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
                        </article>
                      </MessageScrollerItem>
                    )
                  })}
                  {busy && !thinking && (
                    <MessageScrollerItem messageId="reply-progress" className="px-1">
                      <ThoughtLine
                        working={busy}
                        label={waitingForText ? 'Working on your reply…' : 'Writing your reply…'}
                        collapsible={false}
                        fontSize={14}
                        color="var(--muted-foreground)"
                        glyphColor="var(--brand)"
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
          {historyError && (
            <p role="alert" className="mb-3 text-center text-sm text-red-700 dark:text-red-200">{historyError}</p>
          )}
          {attachError && (
            <p role="alert" className="mb-3 text-center text-sm text-red-700 dark:text-red-200">{attachError}</p>
          )}
          {imagesUnsupported && (
            <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">
              This chat includes images, which {selected?.name} can’t read. Choose a model marked Images, or start a new chat.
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
          {error && (
            <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
              <p>{error.message || 'Unable to connect. Please retry.'}</p>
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
            onAttachFiles={attachFiles}
            accept={attachmentAccept({ allowImages: selected?.acceptsImages ?? false })}
            attachLabel={selected?.acceptsImages ? 'Attach images or files' : 'Attach text files'}
            onSend={(text, detail) => {
              const files = detail.attachments.flatMap(attachment => {
                const file = preparedRef.current.get(attachment.id)
                return file ? [file] : []
              })
              if ((!text.trim() && !files.length) || busy || !canSend || !detail.model) return false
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
              void sendMessage(text.trim() ? { text, files } : { files }, {
                body: requestOptionsFor(detail.model.key, detail.effort),
              })
            }}
          />
          <p className="mt-3 text-center text-xs text-muted-foreground/75">
            {!history
              ? 'Chats aren’t saved. Refreshing clears this conversation.'
              : history.isSynced(activeChatId)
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
          <LegalLinks className="mt-1 text-xs text-muted-foreground/75" />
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
