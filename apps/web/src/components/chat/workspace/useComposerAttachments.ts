import { useCallback, useRef, useState } from 'react'
import type { PromptBarAttachment } from '../promptBar'
import {
  AttachmentError,
  MAX_ATTACHMENTS_PER_MESSAGE,
  prepareAttachment,
  type AttachmentFilePart,
} from '../../../lib/attachments'

// Files prepared in the composer, until they're sent, and the error shown
// above it when a file can't be attached or a message can't be sent.
export function useComposerAttachments() {
  // Prepared files, by attachment ID.
  const preparedRef = useRef(new Map<string, AttachmentFilePart>())
  const [error, setError] = useState<string | null>(null)

  // Prepares files for the composer. Images are only accepted while the
  // selected model can read them.
  const attach = async (files: File[], current: PromptBarAttachment[], allowImages: boolean) => {
    setError(null)
    const room = MAX_ATTACHMENTS_PER_MESSAGE - current.length
    if (files.length > room) setError(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files to a message.`)
    const results = await Promise.allSettled(files.slice(0, Math.max(0, room)).map(file =>
      prepareAttachment(file, { allowImages })))
    const failure = results.find(result => result.status === 'rejected')
    if (failure) {
      setError(failure.reason instanceof AttachmentError ? failure.reason.message : 'A file couldn’t be attached. Please retry.')
    }
    return results.flatMap(result => {
      if (result.status === 'rejected') return []
      const id = crypto.randomUUID()
      preparedRef.current.set(id, result.value)
      return [{ id, name: result.value.filename ?? 'Untitled', mediaType: result.value.mediaType, url: result.value.url }]
    })
  }

  // The prepared files for the composer's attachments.
  const filesFor = (attachments: PromptBarAttachment[]) => attachments.flatMap(attachment => {
    const file = preparedRef.current.get(attachment.id)
    return file ? [file] : []
  })

  // Forgets attachments once they're sent.
  const forget = (attachments: PromptBarAttachment[]) => {
    attachments.forEach(attachment => preparedRef.current.delete(attachment.id))
  }

  // Clears the composer's files and error, e.g. when another chat is shown.
  const reset = useCallback(() => {
    setError(null)
    preparedRef.current.clear()
  }, [])

  return { error, setError, attach, filesFor, forget, reset }
}
