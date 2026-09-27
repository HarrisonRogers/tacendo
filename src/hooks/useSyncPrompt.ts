import { useEffect, useRef } from 'react'
import { toast } from '../components/ui/toast'

// Remembered per account in this browser. Only a flag; no chat data.
function seenKey(userId: string) {
  return `private-ai:sync-prompt-seen:${userId}`
}

function hasSeen(userId: string) {
  try {
    return localStorage.getItem(seenKey(userId)) !== null
  } catch {
    return false
  }
}

function markSeen(userId: string) {
  try {
    localStorage.setItem(seenKey(userId), '1')
  } catch {
    // Storage blocked; the prompt may show again next visit.
  }
}

// The first time an account without sync opens the workspace in a browser
// (for a new account, right after sign-up), explains that chats stay on this
// device and offers to set up sync. Closes once sync setup is opened.
export function useSyncPrompt(userId: string, show: boolean, openSync: () => void) {
  const openSyncRef = useRef(openSync)
  openSyncRef.current = openSync
  const id = `sync-prompt:${userId}`

  useEffect(() => {
    if (!show) {
      toast.close(id)
      return
    }
    if (hasSeen(userId)) return
    markSeen(userId)
    toast.add({
      id,
      title: 'Chats are saved on this device only',
      description: 'To use your account across devices, sync your chats with a passkey.',
      timeout: 0,
      actionProps: {
        children: 'Sync',
        onClick: () => {
          toast.close(id)
          openSyncRef.current()
        },
      },
    })
  }, [id, userId, show])
}
