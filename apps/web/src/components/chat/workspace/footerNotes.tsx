// Where the chat on screen is kept: in memory only (without history), synced,
// or on this device.
export type ChatStorage = 'memory' | 'synced' | 'device'

export function StorageNote({ storage }: { storage: ChatStorage }) {
  return (
    <p className="mt-3 text-center text-xs text-muted-foreground/75">
      {storage === 'memory'
        ? 'Chats aren’t saved. Refreshing clears this conversation.'
        : storage === 'synced'
          ? 'This chat is encrypted in your browser and synced to your devices. Messages still pass through our server to reach the model.'
          : 'This chat is saved on this device only. Messages still pass through our server to reach the model.'}
    </p>
  )
}

export function IncognitoNote() {
  return (
    <p role="status" className="mt-1.5 text-center text-xs text-muted-foreground/75">
      Incognito: the model provider receives this conversation and its attachments.
      Inference runs outside a TEE.
    </p>
  )
}

export function AiDisclaimer() {
  return (
    <p className="mt-2 text-center text-xs text-muted-foreground/75">
      AI can make mistakes. Check important information.
    </p>
  )
}
