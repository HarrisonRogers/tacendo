import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useChat } from '@ai-sdk/react'
import PromptBar, { type PromptBarProps } from '../promptBar'
import WorkspaceHeader from './workspaceHeader'
import EmptyChat from './emptyChat'
import Conversation from './conversation'
import ComposerNotices from './composerNotices'
import GuestLimitCard from './guestLimitCard'
import KeepOnDeviceToggle from './keepOnDeviceToggle'
import { AiDisclaimer, IncognitoNote, StorageNote } from './footerNotes'
import { useComposerAppearance } from './composerAppearance'
import { useComposerAttachments } from './useComposerAttachments'
import { useExitFade } from './useExitFade'
import { useModelCatalog, type ListedCatalog } from './useModelCatalog'
import { useWorkspaceChats } from './useWorkspaceChats'
import ChatSidebar, { type ChatSection } from '../../sidebar/chatSidebar'
import type { WorkspaceAccount } from '../../sidebar/sidebarAccount'
import { SidebarInset, SidebarProvider } from '../../animate-ui/components/radix/sidebar'
import type { WorkspaceHistory } from '../../../hooks/useWorkspaceHistory'
import { MAX_RUNNING_REPLIES } from '../../../hooks/useChatSessions'
import { GUEST_MAX_MESSAGE_BYTES, GUEST_MAX_OUTPUT_TOKENS } from '../../../lib/guest'
import { MAX_IMAGES_PER_CHAT, attachmentAccept, isImagePart } from '../../../lib/attachments'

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
  // The model catalog the page loaded with, so the models show before the
  // live catalog arrives.
  initialCatalog?: ListedCatalog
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
  // Told whether a reply is running in any chat; told false on unmount.
  onReplyRunningChange?: (running: boolean) => void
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
  // A page shown in place of the chat (e.g. Decide), beside the same sidebar.
  // Replies keep streaming in the background while it's open.
  panel?: ReactNode
}

export default function Workspace({ description, inferenceConnected, getAccessToken, account, chatDisabledReason, history, defaultModel, initialCatalog, outOfCredit, creditLoading, initialPrompt, onInitialPromptHandled, onTopUp, onReplyDone, onReplyRunningChange, chatId: urlChatId, onOpenChat, guest, enter = true, onReadyChange, panel }: WorkspaceProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const exiting = useExitFade(pageRef)
  // Remounting the composer clears it, e.g. when another chat is shown.
  const [composerKey, setComposerKey] = useState(0)
  const attachments = useComposerAttachments()
  const { sessions, shown, loadingChat, historyError, openChat, startNewChat, deleteChat, moveChat } = useWorkspaceChats({
    history,
    getAccessToken,
    maxOutputTokens: guest ? GUEST_MAX_OUTPUT_TOKENS : undefined,
    onResponse: guest?.onResponse,
    onReplyDone,
    urlChatId,
    onOpenChat,
    onShow: () => {
      attachments.reset()
      setComposerKey(key => key + 1)
    },
  })
  const replyRunning = sessions.running.size > 0
  useEffect(() => {
    if (!replyRunning || !onReplyRunningChange) return
    onReplyRunningChange(true)
    return () => onReplyRunningChange(false)
  }, [replyRunning, onReplyRunningChange])
  const catalog = useModelCatalog({ guestMode: Boolean(guest), shown, defaultModel, initialCatalog })
  const { selected, selectedModel } = catalog
  const composerAppearance = useComposerAppearance()
  const activeChatId = shown.saved ? shown.id : null
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    chat: shown.chat,
    // Batch streamed chunks into one render per 50ms. Rendering every chunk
    // of a fast model can exceed React's nested update limit.
    throttle: 50,
  })
  // Fixed at mount, so the composer keeps it if it can't be sent.
  const [initialDraft] = useState(() => initialPrompt?.trim() ?? '')
  const initialPromptHandledRef = useRef(false)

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

  // Every image in the chat is sent again with each message.
  const chatImages = useMemo(() => messages.reduce((total, message) => total + message.parts.filter(isImagePart).length, 0), [messages])
  const imagesUnsupported = chatImages > 0 && selected !== undefined && !selected.acceptsImages
  // Visitors send one free message at a time, so the count stays accurate.
  const guestBlocked = guest !== undefined && (guest.messagesLeft <= 0 || sessions.running.size > 0)
  const canSend = !chatDisabledReason && !outOfCredit && !loadingChat && inferenceConnected && !catalog.loading && !catalog.error && Boolean(selectedModel) && !imagesUnsupported && !atReplyLimit && !guestBlocked
  // The server refuses longer free messages; they're kept in the composer.
  const tooLongForGuest = (text: string) => guest !== undefined && textEncoder.encode(text).length > GUEST_MAX_MESSAGE_BYTES
  const requestOptions = catalog.requestOptionsFor(selectedModel)
  // While synced history is unlocked, a new chat can be kept on this device
  // instead. The choice is fixed once its first message is sent.
  const choosesStorage = Boolean(history?.isSynced(null)) && !shown.saved && messages.length === 0

  const onReadyChangeRef = useRef(onReadyChange)
  onReadyChangeRef.current = onReadyChange
  useEffect(() => { onReadyChangeRef.current?.(history?.ready ?? true) }, [history?.ready])
  useEffect(() => () => onReadyChangeRef.current?.(false), [])

  // Sends the initial prompt once the models and balance have loaded. If
  // sending isn't possible, it stays in the composer for the user to send.
  useEffect(() => {
    if (!initialDraft || initialPromptHandledRef.current || catalog.loading || creditLoading) return
    initialPromptHandledRef.current = true
    onInitialPromptHandled?.()
    if (!canSend || messages.length > 0 || tooLongForGuest(initialDraft)) return
    void sendMessage({ text: initialDraft, metadata: { model: selectedModel } }, { body: requestOptions })
    // Remount the composer so it no longer shows the sent prompt.
    setComposerKey(key => key + 1)
  })

  const send: PromptBarProps['onSend'] = (text, detail) => {
    const files = attachments.filesFor(detail.attachments)
    if ((!text.trim() && !files.length) || busy || !canSend || !detail.model) return false
    if (tooLongForGuest(text)) {
      attachments.setError('Free messages are limited to a few paragraphs. Shorten it, or connect your wallet to send more.')
      return false
    }
    const newImages = files.filter(isImagePart).length
    if (newImages && !catalog.models.find(model => model.key === detail.model?.key)?.acceptsImages) {
      attachments.setError(`${detail.model.name} can’t read images. Choose a model marked Images, or remove them.`)
      return false
    }
    if (chatImages + newImages > MAX_IMAGES_PER_CHAT) {
      attachments.setError(`A chat can include up to ${MAX_IMAGES_PER_CHAT} images. Start a new chat to send more.`)
      return false
    }
    attachments.setError(null)
    attachments.forget(detail.attachments)
    // Recorded with the message, so the chat reopens on this model.
    const metadata = { model: detail.model.key }
    void sendMessage(text.trim() ? { text, files, metadata } : { files, metadata }, {
      body: catalog.requestOptionsFor(detail.model.key, detail.effort),
    })
  }

  return (
    <SidebarProvider ref={pageRef} inert={exiting} aria-busy={exiting} className={`${enter ? 'chat-enter ' : ''}h-dvh bg-background text-foreground`}>
      <ChatSidebar
        sections={history?.sections ?? NO_HISTORY}
        activeChatId={activeChatId}
        account={account}
        onConnectWallet={guest?.onConnectWallet}
        newChatDisabled={!panel && messages.length === 0 && activeChatId === null && !loadingChat && !urlChatId}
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

        {panel ? (
          <main className="min-h-0 flex-1 overflow-y-auto">{panel}</main>
        ) : (
          <>
            {messages.length === 0 && loadingChat ? (
              <div className="flex-1" aria-busy />
            ) : messages.length === 0 ? (
              <EmptyChat description={description} />
            ) : (
              <Conversation
                key={composerKey}
                messages={messages}
                busy={busy}
                waitingForText={waitingForText}
                thinking={thinking}
                timing={sessions.timing(shown.id)}
                retryDisabled={busy || !canSend}
                // Keeps the user message and drops the reply after it, so the
                // prompt is sent again as-is.
                onRetry={messageId => { void regenerate({ messageId, body: requestOptions }) }}
              />
            )}

            <footer className="mx-auto w-full max-w-3xl shrink-0 px-5 pt-3 pb-5 sm:px-8">
              <ComposerNotices
                modelsError={catalog.error}
                historyError={historyError ?? shown.saveError}
                attachError={attachments.error}
                imagesUnreadableBy={imagesUnsupported ? selected?.name : undefined}
                atReplyLimit={atReplyLimit}
                chatDisabledReason={chatDisabledReason}
                outOfCredit={outOfCredit}
                inferenceConnected={inferenceConnected}
                error={error}
                otherRepliesRunning={sessions.running.size > 0}
                retryDisabled={busy || !canSend}
                onRetry={() => { void regenerate({ body: requestOptions }) }}
                onTopUp={onTopUp}
                guest={guest}
              />
              {choosesStorage && history && (
                <KeepOnDeviceToggle
                  checked={!history.isSynced(shown.id)}
                  onChange={checked => history.keepOnDevice(shown.id, checked)}
                />
              )}
              {guest && guest.messagesLeft <= 0 && !busy ? (
                <GuestLimitCard onConnectWallet={guest.onConnectWallet} />
              ) : (
                <PromptBar
                  key={composerKey}
                  {...composerAppearance}
                  defaultDraft={composerKey === 0 ? initialDraft : undefined}
                  models={catalog.composerModels}
                  modelsLoading={catalog.loading}
                  selectedModel={selectedModel}
                  onModelChange={catalog.selectModel}
                  lockedLabel="Connect wallet"
                  efforts={catalog.efforts}
                  reasoningAutomatic={catalog.reasoningAutomatic}
                  selectedEffort={catalog.selectedEffort}
                  onEffortChange={catalog.selectEffort}
                  busy={busy}
                  thinking={waitingForText}
                  sendDisabled={!canSend}
                  onStop={() => { void stop() }}
                  // Free messages are text only.
                  onAttachFiles={guest ? undefined : (files, current) => attachments.attach(files, current, selected?.acceptsImages ?? false)}
                  accept={attachmentAccept({ allowImages: selected?.acceptsImages ?? false })}
                  attachLabel={selected?.acceptsImages ? 'Attach images or files' : 'Attach text files'}
                  onSend={send}
                />
              )}
              <StorageNote storage={!history ? 'memory' : history.isSynced(shown.id) ? 'synced' : 'device'} />
              {selected?.privacy === 'Incognito' && <IncognitoNote />}
              <AiDisclaimer />
            </footer>
          </>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}
