import type { FileUIPart } from 'ai'

// Files attached to a message are prepared in the browser before they're sent
// or saved. Images are redrawn and re-encoded as JPEG, which caps their size
// and drops metadata such as location. Other files must be UTF-8 text; they
// work with every model, which reads them as part of the message.
//
// The limits are shared with src/lib/confidentialChat.ts. Convex keeps its own
// copy of the size limit; see convex/chats/mutations/save.ts.

export const IMAGE_MEDIA_TYPE = 'image/jpeg'
const TEXT_MEDIA_TYPE = 'text/plain'
export const ATTACHMENT_MEDIA_TYPES = [IMAGE_MEDIA_TYPE, TEXT_MEDIA_TYPE] as const
export type AttachmentMediaType = (typeof ATTACHMENT_MEDIA_TYPES)[number]

export const MAX_ATTACHMENTS_PER_MESSAGE = 4
// Every image is sent again with each message, so this bounds request size.
export const MAX_IMAGES_PER_CHAT = 10
export const MAX_IMAGE_BYTES = 1_000_000
export const MAX_TEXT_FILE_BYTES = 100_000
export const MAX_FILENAME_LENGTH = 200
// Longest side, in pixels. Larger images cost more tokens without most
// models seeing more detail.
const MAX_IMAGE_EDGE = 1568
const JPEG_QUALITIES = [0.85, 0.7, 0.5]

// Length of a base64 data URL holding `bytes` bytes of `mediaType`.
export function dataUrlLength(mediaType: string, bytes: number) {
  return `data:${mediaType};base64,`.length + Math.ceil(bytes / 3) * 4
}

export class AttachmentError extends Error {}

export type AttachmentFilePart = FileUIPart & { mediaType: AttachmentMediaType }

export function isAttachmentPart(part: { type: string }): part is AttachmentFilePart {
  return part.type === 'file' && ATTACHMENT_MEDIA_TYPES.includes((part as FileUIPart).mediaType as AttachmentMediaType)
}

export function isImagePart(part: { type: string }) {
  return isAttachmentPart(part) && part.mediaType === IMAGE_MEDIA_TYPE
}

function filename(file: File) {
  const name = file.name.trim() || 'Untitled'
  return name.length > MAX_FILENAME_LENGTH ? `${name.slice(0, MAX_FILENAME_LENGTH - 1)}…` : name
}

export function bytesToDataUrl(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, mediaType: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([bytes], { type: mediaType }))
  })
}

// The bytes of a base64 data URL made by bytesToDataUrl.
export function dataUrlBytes(url: string) {
  const comma = url.indexOf(',')
  if (comma < 0 || !url.slice(0, comma).endsWith(';base64')) throw new Error('Invalid file.')
  return Uint8Array.from(atob(url.slice(comma + 1)), char => char.charCodeAt(0))
}

async function encodeImage(file: File) {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AttachmentError(`${filename(file)} couldn’t be opened. Try a JPEG, PNG, WebP or GIF image.`)
  }
  try {
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new AttachmentError(`${filename(file)} couldn’t be prepared. Please retry.`)
    // JPEG has no transparency; fill it as most viewers would show it.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of JPEG_QUALITIES) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, IMAGE_MEDIA_TYPE, quality))
      if (blob && blob.size <= MAX_IMAGE_BYTES) return await blob.arrayBuffer()
    }
    throw new AttachmentError(`${filename(file)} is too detailed to attach. Try a smaller image.`)
  } finally {
    bitmap.close()
  }
}

async function readText(file: File) {
  if (file.size > MAX_TEXT_FILE_BYTES) {
    throw new AttachmentError(`${filename(file)} is too large. Text files can be up to ${MAX_TEXT_FILE_BYTES / 1000} KB.`)
  }
  const bytes = await file.arrayBuffer()
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (!text.includes('\0')) return bytes
  } catch {
    // Not UTF-8 text.
  }
  throw new AttachmentError(`${filename(file)} can’t be attached. Attach images or text files, such as code, Markdown or CSV. PDFs and documents aren’t supported yet.`)
}

// Text files are recognised by their contents, so any UTF-8 file can be
// dropped or pasted. The file picker offers these common ones.
const TEXT_FILE_EXTENSIONS = [
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.jsonl', '.yaml', '.yml', '.toml', '.xml', '.ini', '.env', '.log',
  '.html', '.css', '.scss', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte',
  '.py', '.rb', '.php', '.go', '.rs', '.java', '.kt', '.swift', '.c', '.h', '.cpp', '.hpp', '.cs', '.sh', '.zsh', '.sql', '.graphql',
]

// The file picker's accept list: only files the selected model can read.
export function attachmentAccept({ allowImages }: { allowImages: boolean }) {
  return [...(allowImages ? ['image/*'] : []), 'text/*', ...TEXT_FILE_EXTENSIONS].join(',')
}

// Throws an AttachmentError, with a message to show, when a file can't be attached.
export async function prepareAttachment(file: File, { allowImages }: { allowImages: boolean }): Promise<AttachmentFilePart> {
  if (file.type.startsWith('image/')) {
    if (!allowImages) throw new AttachmentError('This model can’t read images. Choose a model marked Images to attach them.')
    return { type: 'file', mediaType: IMAGE_MEDIA_TYPE, filename: filename(file), url: await bytesToDataUrl(await encodeImage(file), IMAGE_MEDIA_TYPE) }
  }
  return { type: 'file', mediaType: TEXT_MEDIA_TYPE, filename: filename(file), url: await bytesToDataUrl(await readText(file), TEXT_MEDIA_TYPE) }
}
