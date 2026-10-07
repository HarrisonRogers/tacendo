import type { UIMessage } from 'ai';
import { z } from 'zod';
import {
  ATTACHMENT_MEDIA_TYPES,
  MAX_FILENAME_LENGTH,
  isAttachmentPart,
} from './attachments';

// Shape of a message as saved, synced or on this device. Decrypted messages
// are parsed with it before they're shown. Attached files are saved without
// their contents, which are stored separately by message ID and position
// among the message's files. `model` is the model a message was sent to or
// answered by, so a chat reopens on it; messages saved before it was added
// have none.
const modelKey = z.string().min(1).max(256);

export const storedMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  model: modelKey.optional(),
  parts: z
    .array(
      z.discriminatedUnion('type', [
        z.object({ type: z.literal('text'), text: z.string() }),
        z.object({
          type: z.literal('file'),
          mediaType: z.enum(ATTACHMENT_MEDIA_TYPES),
          filename: z.string().max(MAX_FILENAME_LENGTH).optional(),
        }),
      ]),
    )
    .min(1)
    .max(128),
});

export type StoredMessage = z.infer<typeof storedMessage>;

function textParts(message: UIMessage) {
  return message.parts.flatMap((part) =>
    part.type === 'text' && part.text
      ? [{ type: 'text' as const, text: part.text }]
      : [],
  );
}

// Only users attach files.
export function fileParts(message: UIMessage) {
  return message.role === 'user' ? message.parts.filter(isAttachmentPart) : [];
}

function storedParts(message: UIMessage): StoredMessage['parts'] {
  // Typed explicitly: TypeScript can't infer one element type from the text
  // and file branches.
  return message.parts.flatMap<StoredMessage['parts'][number]>((part) => {
    if (part.type === 'text')
      return part.text ? [{ type: 'text' as const, text: part.text }] : [];
    if (message.role === 'user' && isAttachmentPart(part)) {
      return [
        {
          type: 'file' as const,
          mediaType: part.mediaType,
          ...(part.filename ? { filename: part.filename } : {}),
        },
      ];
    }
    return [];
  });
}

export function storedFileCount(message: StoredMessage) {
  return message.parts.filter((part) => part.type === 'file').length;
}

// Puts a saved message's file contents (data URLs, in order) back in place.
export function restoreMessage(
  message: StoredMessage,
  fileUrls: string[],
): UIMessage {
  if (fileUrls.length !== storedFileCount(message))
    throw new Error('Invalid message.');
  let index = 0;
  return {
    id: message.id,
    role: message.role,
    ...(message.model ? { metadata: { model: message.model } } : {}),
    parts: message.parts.map((part) =>
      part.type === 'file' ? { ...part, url: fileUrls[index++] } : part,
    ),
  };
}

const modelMetadata = z.object({ model: modelKey });

// The model a message was sent to (user) or answered by (assistant).
export function messageModel(message: UIMessage) {
  const parsed = modelMetadata.safeParse(message.metadata);
  return parsed.success ? parsed.data.model : undefined;
}

// The model a chat last used: the latest message that records one.
export function chatModel(messages: UIMessage[]) {
  for (let index = messages.length - 1; index >= 0; index--) {
    const model = messageModel(messages[index]);
    if (model) return model;
  }
  return undefined;
}

// Messages without text or files (a reply that failed before any output)
// aren't saved, so positions match what the model sees.
export function savableMessages(messages: UIMessage[]) {
  return messages.filter(
    (message) =>
      storedParts(message).length > 0 &&
      (message.role === 'user' || message.role === 'assistant'),
  );
}

export function serializeMessage(message: UIMessage) {
  const model = messageModel(message);
  return JSON.stringify({
    id: message.id,
    role: message.role,
    ...(model ? { model } : {}),
    parts: storedParts(message),
  });
}

export function titleFrom(message: UIMessage) {
  const text =
    textParts(message)
      .map((part) => part.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim() ||
    fileParts(message)
      .map((part) => part.filename)
      .filter(Boolean)
      .join(', ');
  return text.length > 80 ? `${text.slice(0, 79)}…` : text || 'New chat';
}

// A chat that isn't in the user's history, e.g. a link to a deleted chat.
// `syncedLocked` means it may be a synced chat that's locked.
export class ChatNotFoundError extends Error {
  constructor(readonly syncedLocked = false) {
    super('Chat not found.');
    this.name = 'ChatNotFoundError';
  }
}
