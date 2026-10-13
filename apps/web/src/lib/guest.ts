// Free messages for visitors who haven't connected a wallet. Shared by the
// browser and the server (src/server/chat.server.ts), which enforces every
// limit here itself: the count kept in this browser only decides what the UI
// shows, since anyone can clear it.

export const GUEST_MESSAGE_LIMIT = 3
// Free messages use the cheapest few models that answer without reasoning.
export const GUEST_MODEL_COUNT = 3
export const GUEST_MAX_OUTPUT_TOKENS = 1024
// Plaintext bytes in one free message, which leaves no room for files.
export const GUEST_MAX_MESSAGE_BYTES = 8_000
// Plaintext bytes in one free reply sent back as context (1024 tokens fit).
export const GUEST_MAX_REPLY_BYTES = 16_000

// Device history for guest chats, until they're moved to the account that
// signs in on this device. Convex user IDs never take this form.
export const GUEST_HISTORY_ID = 'guest'

// Deliberately unremarkable, so it isn't obvious what clearing it does.
const USED_KEY = '_tcx_q7Zr4mK2vT'

// Free messages this browser has used.
export function readGuestMessagesUsed() {
  try {
    const used = Number(localStorage.getItem(USED_KEY))
    return Number.isInteger(used) && used > 0 ? Math.min(used, GUEST_MESSAGE_LIMIT) : 0
  } catch {
    return 0
  }
}

// Records `used` free messages, never lowering the count. Returns the count.
export function writeGuestMessagesUsed(used: number) {
  const next = Math.min(Math.max(readGuestMessagesUsed(), used), GUEST_MESSAGE_LIMIT)
  try {
    localStorage.setItem(USED_KEY, String(next))
  } catch {
    // Storage blocked; the server still enforces the limit.
  }
  return next
}
