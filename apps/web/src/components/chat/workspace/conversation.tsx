import type { UIMessage } from 'ai'
import ChatMessage from './chatMessage'
import ThoughtLine from '../thoughtLine'
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '../../ui/messageScroller'
import type { ChatTiming } from '../../../hooks/useChatSessions'

type ConversationProps = {
  messages: UIMessage[]
  busy: boolean
  // The reply hasn't produced any text yet.
  waitingForText: boolean
  // The model is reasoning, so the reply's own thought line shows progress.
  thinking: boolean
  timing?: ChatTiming
  // Sends the latest user message again, discarding the reply to it.
  onRetry: (messageId: string) => void
  retryDisabled: boolean
}

export default function Conversation({ messages, busy, waitingForText, thinking, timing, onRetry, retryDisabled }: ConversationProps) {
  const lastMessage = messages.at(-1)
  const lastUserMessage = messages.filter(message => message.role === 'user').at(-1)
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport aria-label="Conversation">
          <MessageScrollerContent className="mx-auto max-w-3xl px-5 py-8 sm:px-8" aria-busy={busy}>
            {messages.map(message => (
              <ChatMessage
                key={message.id}
                message={message}
                reasoningLive={thinking && message.id === lastMessage?.id}
                reasoningTime={timing?.reasoning.get(message.id)}
                onRetry={message.id === lastUserMessage?.id ? () => onRetry(message.id) : undefined}
                retryDisabled={retryDisabled}
              />
            ))}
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
  )
}
