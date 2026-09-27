import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { Link, useBlocker, type ShouldBlockFn } from '@tanstack/react-router'
import PromptBar from './promptBar'
import ModelProviderIcon from './modelProviderIcon'
import MessageMarkdown from './messageMarkdown'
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
import { getPhalaModels } from '../../functions/models'
import type { WorkspaceHistory } from '../../hooks/useWorkspaceHistory'

const EFFORTS = ['Low', 'Medium', 'High']
const NO_EFFORTS: string[] = []

// Without history (preview mode), chats live only in memory.
const NO_HISTORY: ChatSection[] = [{ id: 'none', label: 'Previous chats', chats: [], emptyText: 'No previous chats yet.' }]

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
}

export default function Workspace({ description, inferenceConnected, getAccessToken, account, chatDisabledReason, history, defaultModel }: WorkspaceProps) {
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
  const loadTokenRef = useRef(0)
  const [activeChatId, setActiveChatId] = useState<string | null>(null)
  const [loadingChat, setLoadingChat] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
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
        chatIdRef.current ??= crypto.randomUUID()
        const chatId = chatIdRef.current
        try {
          await current.sync(chatId, messages)
        } catch {
          throw new Error('Your message couldn’t be saved, so it wasn’t sent. Please retry.')
        }
        setActiveChatId(chatId)
      }
      return { body: { ...body, id, messages, trigger, messageId } }
    },
  }))
  const { messages, sendMessage, status, error, stop, regenerate, setMessages, clearError } = useChat({
    transport,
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
  const [models, setModels] = useState<Awaited<ReturnType<typeof getPhalaModels>>['models']>([])
  const composerModels = useMemo(() => models.map(model => ({
    ...model,
    icon: <ModelProviderIcon modelId={model.key} />,
  })), [models])
  const [selectedModel, setSelectedModel] = useState('')
  const [appDefaultModel, setAppDefaultModel] = useState('')
  const [selectedEffort, setSelectedEffort] = useState('Low')
  const [modelsLoading, setModelsLoading] = useState(true)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [modelsRetry, setModelsRetry] = useState(0)
  const busy = status === 'submitted' || status === 'streaming'
  const lastMessage = messages.at(-1)
  const waitingForText = busy && (
    lastMessage?.role !== 'assistant' ||
    !lastMessage.parts.some(part => part.type === 'text' && part.text.trim())
  )

  useEffect(() => () => { void stop() }, [stop])

  useEffect(() => () => {
    exitAnimationsRef.current.forEach(animation => animation.cancel())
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
      // Fade the content into the shared dark background before the route unmounts.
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
    void getPhalaModels().then(catalog => {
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
      if (!cancelled) setModelsError('Unable to load Phala models. Please retry.')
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

  const canSend = !chatDisabledReason && !loadingChat && inferenceConnected && !modelsLoading && !modelsError && Boolean(selectedModel)
  const supportsEffort = models.find(model => model.key === selectedModel)?.supportsReasoningEffort ?? false
  const requestOptions = {
    model: selectedModel,
    ...(supportsEffort ? { effort: selectedEffort.toLowerCase() } : {}),
  }

  const newChat = () => {
    if (busy) return
    loadTokenRef.current++
    chatIdRef.current = null
    setMessages([])
    setActiveChatId(null)
    setLoadingChat(false)
    setHistoryError(null)
    clearError()
    setComposerKey(key => key + 1)
  }

  const selectChat = async (chatId: string) => {
    if (busy || !history || chatId === activeChatId) return
    const token = ++loadTokenRef.current
    setLoadingChat(true)
    setHistoryError(null)
    try {
      const loaded = await history.load(chatId)
      if (token !== loadTokenRef.current) return
      chatIdRef.current = chatId
      setMessages(loaded)
      setActiveChatId(chatId)
      clearError()
      setComposerKey(key => key + 1)
    } catch {
      if (token === loadTokenRef.current) setHistoryError('This chat couldn’t be decrypted. It may be damaged or from another account.')
    } finally {
      if (token === loadTokenRef.current) setLoadingChat(false)
    }
  }

  return (
    <SidebarProvider ref={pageRef} inert={exiting} aria-busy={exiting} className="chat-enter h-dvh bg-[#120f17] text-zinc-100">
      <ChatSidebar
        sections={history?.sections ?? NO_HISTORY}
        activeChatId={activeChatId}
        account={account}
        newChatDisabled={busy || (messages.length === 0 && activeChatId === null && !loadingChat)}
        chatsDisabled={busy}
        onNewChat={newChat}
        onSelectChat={chatId => { void selectChat(chatId) }}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-[#120f17]">
        <WorkspaceHeader />

        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
            <p className="mb-4 text-xs tracking-[0.2em] text-zinc-500 uppercase">A fresh conversation</p>
            <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">What’s on your mind?</h1>
            <p className="mt-4 text-zinc-400">{description}</p>
          </div>
        ) : (
          <MessageScrollerProvider key={composerKey} autoScroll>
            <MessageScroller className="flex-1">
              <MessageScrollerViewport aria-label="Conversation">
                <MessageScrollerContent className="mx-auto max-w-3xl px-5 py-8 sm:px-8" aria-busy={busy}>
                  {messages.map(message => {
                    const text = message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('')
                    if (!text) return null
                    return (
                      <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={message.role === 'user'}>
                        <article className={message.role === 'user' ? 'ml-auto min-w-0 max-w-[90%] rounded-2xl bg-white/[0.06] px-5 py-4' : 'min-w-0 px-1'}>
                          {message.role !== 'user' && (
                            <p className="mb-2 text-xs font-medium text-zinc-500">Private AI</p>
                          )}
                          <MessageMarkdown text={text} />
                        </article>
                      </MessageScrollerItem>
                    )
                  })}
                  {busy && (
                    <MessageScrollerItem messageId="reply-progress" className="px-1">
                      <ThoughtLine
                        working={busy}
                        label={waitingForText ? 'Working on your reply…' : 'Writing your reply…'}
                        collapsible={false}
                        fontSize={14}
                        color="#a1a1aa"
                        glyphColor="#b39dff"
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
            <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-sm text-red-200">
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
            <p role="alert" className="mb-3 text-center text-sm text-red-200">{historyError}</p>
          )}
          {chatDisabledReason && (
            <p role="status" className="mb-3 text-center text-sm text-amber-200">{chatDisabledReason}</p>
          )}
          {!chatDisabledReason && !inferenceConnected && (
            <p role="status" className="mb-3 text-center text-sm text-amber-200">Chat is not connected yet. Add the Phala API key to get started.</p>
          )}
          {error && (
            <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-200">
              <p>{error.message || 'Unable to connect. Please retry.'}</p>
              <button type="button" disabled={busy || !canSend} onClick={() => {
                void regenerate({ body: requestOptions })
              }} className="shrink-0 rounded-md px-2 py-1 font-medium underline underline-offset-4 disabled:opacity-40">Retry</button>
            </div>
          )}
          <PromptBar
            key={composerKey}
            width={704}
            background="#242129"
            menuBackground="#302c36"
            placeholder={modelsLoading ? 'Loading models…' : 'Ask anything…'}
            sources={[]}
            commands={[]}
            models={composerModels}
            selectedModel={selectedModel}
            onModelChange={setSelectedModel}
            efforts={supportsEffort ? EFFORTS : NO_EFFORTS}
            selectedEffort={selectedEffort}
            onEffortChange={setSelectedEffort}
            busy={busy}
            sendDisabled={!canSend}
            onStop={() => { void stop() }}
            onSend={(text, detail) => {
              if (!text.trim() || busy || !canSend || !detail.model) return
              void sendMessage({ text }, {
                body: {
                  model: detail.model.key,
                  ...(supportsEffort && detail.effort ? { effort: detail.effort.toLowerCase() } : {}),
                },
              })
            }}
          />
          <p className="mt-3 text-center text-xs text-zinc-500">
            {!history
              ? 'Chats aren’t saved. Refreshing clears this conversation.'
              : history.isSynced(activeChatId)
                ? 'This chat is encrypted in your browser and synced to your devices. Messages still pass through our server to reach Phala.'
                : 'This chat is saved on this device only. Messages still pass through our server to reach Phala.'}
          </p>
        </footer>
      </SidebarInset>
    </SidebarProvider>
  )
}

function WorkspaceHeader() {
  const { isMobile, state } = useSidebar()
  return (
    <header className="flex h-15 shrink-0 items-center gap-3 border-b border-white/5 px-4 sm:px-6">
      <SidebarTrigger className="text-zinc-400 hover:bg-white/5 hover:text-white" />
      {(isMobile || state === 'collapsed') && (
        <Link to="/" className="font-heading text-lg font-medium tracking-tight">Private AI</Link>
      )}
    </header>
  )
}
