import type { ReactNode } from 'react'
import { APICallError } from 'ai'
import { MAX_RUNNING_REPLIES } from '../../../hooks/useChatSessions'
import type { GuestAccess } from './workspace'

type ComposerNoticesProps = {
  modelsError: string | null
  retryModelsDisabled: boolean
  onRetryModels: () => void
  // A chat that couldn't be loaded, deleted or saved.
  historyError: string | null
  attachError: string | null
  // Set when the chat has images the selected model can't read.
  imagesUnreadableBy?: string
  atReplyLimit: boolean
  chatDisabledReason?: string
  outOfCredit?: boolean
  inferenceConnected: boolean
  // The shown chat's last reply error.
  error?: Error
  // Replies are streaming in other chats.
  otherRepliesRunning: boolean
  retryDisabled: boolean
  onRetry: () => void
  onTopUp?: () => void
  guest?: GuestAccess
}

// Errors and statuses shown above the composer.
export default function ComposerNotices({ modelsError, retryModelsDisabled, onRetryModels, historyError, attachError, imagesUnreadableBy, atReplyLimit, chatDisabledReason, outOfCredit, inferenceConnected, error, otherRepliesRunning, retryDisabled, onRetry, onTopUp, guest }: ComposerNoticesProps) {
  // /api/chat answers 402 when the credit can't cover the reply's worst case.
  const creditError = APICallError.isInstance(error) && error.statusCode === 402
  // A 401 on a free message means they've run out, which the guest card says.
  const guestLimitError = guest !== undefined && APICallError.isInstance(error) && error.statusCode === 401
  return (
    <>
      {modelsError && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-200">
          <p>{modelsError}</p>
          <button
            type="button"
            disabled={retryModelsDisabled}
            onClick={onRetryModels}
            className="shrink-0 rounded-md px-2 py-1 underline underline-offset-4 disabled:opacity-40"
          >Retry</button>
        </div>
      )}
      {historyError && <Notice tone="error">{historyError}</Notice>}
      {attachError && <Notice tone="error">{attachError}</Notice>}
      {imagesUnreadableBy !== undefined && (
        <Notice tone="warning">
          This chat includes images, which {imagesUnreadableBy} can’t read. Choose a model marked Images, or start a new chat.
        </Notice>
      )}
      {atReplyLimit && (
        <Notice tone="warning">
          You can have up to {MAX_RUNNING_REPLIES} replies running at once. Send this once one finishes.
        </Notice>
      )}
      {chatDisabledReason && <Notice tone="warning">{chatDisabledReason}</Notice>}
      {!chatDisabledReason && outOfCredit && !creditError && (
        <div role="status" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          <p>You’re out of credit. Top up to keep chatting.</p>
          {onTopUp && <TextButton onClick={onTopUp} className="shrink-0">Top up</TextButton>}
        </div>
      )}
      {!chatDisabledReason && !inferenceConnected && (
        <Notice tone="warning">Chat is not connected yet. Please try again later.</Notice>
      )}
      {error && !guestLimitError && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
          <p>
            {/* Other replies hold their worst-case cost until they finish. */}
            {creditError && otherRepliesRunning
              ? 'Your other replies are holding credit until they finish. Retry once they’re done, or top up.'
              : error.message || 'Unable to connect. Please retry.'}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            {creditError && onTopUp && <TextButton onClick={onTopUp}>Top up</TextButton>}
            <TextButton disabled={retryDisabled} onClick={onRetry}>Retry</TextButton>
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
    </>
  )
}

// A one-line notice: an error, or a warning that explains why sending is off.
function Notice({ tone, children }: { tone: 'error' | 'warning', children: ReactNode }) {
  return tone === 'error'
    ? <p role="alert" className="mb-3 text-center text-sm text-red-700 dark:text-red-200">{children}</p>
    : <p role="status" className="mb-3 text-center text-sm text-amber-700 dark:text-amber-200">{children}</p>
}

function TextButton({ className, ...props }: { onClick: () => void, disabled?: boolean, className?: string, children: ReactNode }) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded-md px-2 py-1 font-medium underline underline-offset-4 disabled:opacity-40 ${className ?? ''}`}
    />
  )
}
