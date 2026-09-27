import type { UIMessage } from 'ai'
import { z } from 'zod'

// Shape of a message as saved, synced or on this device. Decrypted messages
// are parsed with it before they're shown.
export const storedMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  parts: z.array(z.object({ type: z.literal('text'), text: z.string() })).min(1).max(128),
})

export function textParts(message: UIMessage) {
  return message.parts.flatMap(part => part.type === 'text' && part.text ? [{ type: 'text' as const, text: part.text }] : [])
}

// Messages without text (a reply that failed before any output) aren't
// saved, so positions match what the model sees.
export function savableMessages(messages: UIMessage[]) {
  return messages.filter(message => textParts(message).length > 0 && (message.role === 'user' || message.role === 'assistant'))
}

export function serializeMessage(message: UIMessage) {
  return JSON.stringify({ id: message.id, role: message.role, parts: textParts(message) })
}

export function titleFrom(message: UIMessage) {
  const text = textParts(message).map(part => part.text).join(' ').replace(/\s+/g, ' ').trim()
  return text.length > 80 ? `${text.slice(0, 79)}…` : text || 'New chat'
}
