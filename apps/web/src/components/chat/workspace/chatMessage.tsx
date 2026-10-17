import { useEffect, useState } from 'react'
import type { UIMessage } from 'ai'
import { CheckIcon, CopyIcon, RotateCcwIcon } from 'lucide-react'
import { Button } from '../../ui/button'
import MessageMarkdown from '../messageMarkdown'
import MessageAttachments from '../messageAttachments'
import ThoughtLine from '../thoughtLine'
import { MessageScrollerItem } from '../../ui/messageScroller'
import { receiptStatus } from '../../../lib/confidentialTransport'
import { isAttachmentPart } from '../../../lib/attachments'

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

type ChatMessageProps = {
  message: UIMessage
  // The model is still reasoning in this message.
  reasoningLive: boolean
  // When the model started and stopped reasoning in this message, if known.
  reasoningTime?: { startedAt: number, endedAt?: number }
  // Sends this user message again, replacing everything after it. Only set
  // on the latest user message, so earlier replies are never discarded.
  onRetry?: () => void
  retryDisabled?: boolean
}

export default function ChatMessage({ message, reasoningLive, reasoningTime, onRetry, retryDisabled }: ChatMessageProps) {
  const text = message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('')
  const reasoning = message.parts.flatMap(part => part.type === 'reasoning' && part.text.trim() ? [part.text.trim()] : []).join('\n\n')
  const files = message.role === 'user' ? message.parts.filter(isAttachmentPart) : []
  if (!text && !reasoning && !files.length) return null
  const reasoningSeconds = reasoningTime?.endedAt !== undefined ? (reasoningTime.endedAt - reasoningTime.startedAt) / 1000 : undefined
  return (
    <MessageScrollerItem messageId={message.id} scrollAnchor={message.role === 'user'} className={message.role === 'user' ? 'group/message flex flex-col items-end' : undefined}>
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
      {message.role === 'user' && (text || onRetry) && (
        <UserMessageActions text={text} onRetry={onRetry} retryDisabled={retryDisabled} />
      )}
    </MessageScrollerItem>
  )
}

// Shown under a user message on hover (always on touch screens).
function UserMessageActions({ text, onRetry, retryDisabled }: { text: string, onRetry?: () => void, retryDisabled?: boolean }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <div className="mt-1 flex gap-0.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/message:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
      {onRetry && (
        <Button variant="ghost" size="icon-sm" aria-label="Retry" title="Retry" disabled={retryDisabled} onClick={onRetry}>
          <RotateCcwIcon className="size-3.5" />
        </Button>
      )}
      {text && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={copied ? 'Copied' : 'Copy message'}
          title={copied ? 'Copied' : 'Copy'}
          onClick={() => { void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {}) }}
        >
          {copied ? <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-300" /> : <CopyIcon className="size-3.5" />}
        </Button>
      )}
      <span role="status" className="sr-only">{copied ? 'Message copied' : ''}</span>
    </div>
  )
}
