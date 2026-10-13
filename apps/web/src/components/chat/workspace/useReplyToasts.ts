import { useCallback, useEffect, useRef } from 'react'
import { toast } from '../../ui/toast'
import type { ReplyOutcome } from '../../../hooks/useChatSessions'

// Toasts for replies that finished in the background, one per chat.
export function useReplyToasts() {
  // Toast IDs, by chat ID.
  const toastsRef = useRef(new Map<string, string>())

  // Their chats' replies have stopped, and may belong to locked history.
  useEffect(() => {
    const toasts = toastsRef.current
    return () => toasts.forEach(toastId => toast.close(toastId))
  }, [])

  const close = useCallback((chatId: string) => {
    const toastId = toastsRef.current.get(chatId)
    if (!toastId) return
    toast.close(toastId)
    toastsRef.current.delete(chatId)
  }, [])

  // Says a reply finished, with a way to open its chat. The title is shown
  // only on this screen.
  const notify = useCallback((chatId: string, outcome: ReplyOutcome, title: string | undefined, onOpen: () => void) => {
    close(chatId)
    const toastId = toast.add({
      type: outcome === 'done' ? 'success' : 'error',
      title: outcome === 'done' ? 'Reply ready' : 'Reply failed',
      description: title && title !== '…' ? title : 'In a chat you left.',
      actionProps: {
        children: 'Open',
        onClick: () => {
          close(chatId)
          onOpen()
        },
      },
    })
    toastsRef.current.set(chatId, toastId)
  }, [close])

  return { notify, close }
}
