import { useEffect, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { createFileRoute, Link } from '@tanstack/react-router'
import PromptBar from '../components/PromptBar'
import ThoughtLine from '../components/ThoughtLine'
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '../components/ui/message-scroller'
import { workspaceSearchSchema } from '../lib/search'
import { getWorkspaceInfo } from '../functions/site'

export const Route = createFileRoute('/workspace')({
  ssr: 'data-only',
  validateSearch: workspaceSearchSchema,
  loaderDeps: ({ search }) => ({ mode: search.mode }),
  loader: ({ deps }) => getWorkspaceInfo({ data: deps }),
  head: () => ({ meta: [{ title: 'Workspace — Private AI' }] }),
  component: Workspace,
})

function Workspace() {
  const { description, inferenceConnected } = Route.useLoaderData()
  const { messages, sendMessage, status, error, stop, regenerate, setMessages, clearError } = useChat()
  const [composerKey, setComposerKey] = useState(0)
  const busy = status === 'submitted' || status === 'streaming'
  const lastMessage = messages.at(-1)
  const waitingForText = busy && (
    lastMessage?.role !== 'assistant' ||
    !lastMessage.parts.some(part => part.type === 'text' && part.text.trim())
  )

  useEffect(() => () => { void stop() }, [stop])

  const newChat = () => {
    if (busy) return
    setMessages([])
    clearError()
    setComposerKey(key => key + 1)
  }

  return (
    <main className="flex h-dvh flex-col bg-[#120f17] text-zinc-100">
      <header className="flex shrink-0 items-center justify-between border-b border-white/5 px-5 py-4 sm:px-8">
        <Link to="/" className="font-heading text-lg font-medium tracking-tight">Private AI</Link>
        <button
          type="button"
          onClick={newChat}
          disabled={busy || messages.length === 0}
          className="rounded-lg px-3 py-2 text-sm text-zinc-400 hover:bg-white/5 hover:text-white disabled:cursor-default disabled:opacity-40"
        >
          New chat
        </button>
      </header>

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
                      <article className={message.role === 'user' ? 'ml-auto max-w-[90%] rounded-2xl bg-white/[0.06] px-5 py-4' : 'px-1'}>
                        <p className="mb-2 text-xs font-medium text-zinc-500">{message.role === 'user' ? 'You' : 'Private AI'}</p>
                        <div className="text-[15px] leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</div>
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
        {!inferenceConnected && (
          <p role="status" className="mb-3 text-center text-sm text-amber-200">Chat is not connected yet. Add the Phala API key to get started.</p>
        )}
        {error && (
          <div role="alert" className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-200">
            <p>{error.message || 'Unable to connect. Please retry.'}</p>
            <button type="button" disabled={busy} onClick={() => {
              void regenerate()
            }} className="shrink-0 rounded-md px-2 py-1 font-medium underline underline-offset-4 disabled:opacity-40">Retry</button>
          </div>
        )}
        <PromptBar
          key={composerKey}
          width={704}
          background="#242129"
          menuBackground="#302c36"
          placeholder="Ask anything…"
          sources={[]}
          commands={[]}
          models={[]}
          efforts={[]}
          busy={busy}
          onStop={() => { void stop() }}
          onSend={text => {
            if (!text.trim() || busy) return
            void sendMessage({ text })
          }}
        />
        <p className="mt-3 text-center text-xs text-zinc-500">Chats aren’t saved. Refreshing clears this conversation.</p>
      </footer>
    </main>
  )
}
