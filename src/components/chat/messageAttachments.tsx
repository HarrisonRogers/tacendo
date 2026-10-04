import { HugeiconsIcon } from '@hugeicons/react'
import { File02Icon } from '@hugeicons/core-free-icons'
import type { AttachmentFilePart } from '../../lib/attachments'

// Files attached to a sent message: images as thumbnails, other files by name.
export default function MessageAttachments({ files, className }: { files: AttachmentFilePart[], className?: string }) {
  if (!files.length) return null
  return (
    <ul aria-label="Attachments" className={`flex flex-wrap gap-2 ${className ?? ''}`}>
      {files.map((file, index) => (
        <li key={index} className="min-w-0">
          {file.mediaType.startsWith('image/') ? (
            <img
              src={file.url}
              alt={file.filename ?? 'Attached image'}
              title={file.filename}
              className="max-h-48 max-w-full rounded-xl object-contain"
            />
          ) : (
            <span title={file.filename} className="inline-flex h-9 max-w-64 items-center gap-2 rounded-lg bg-background/60 px-3 text-sm">
              <HugeiconsIcon icon={File02Icon} size={15} strokeWidth={1.8} className="shrink-0 text-muted-foreground" />
              <span className="truncate">{file.filename ?? 'Attached file'}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
