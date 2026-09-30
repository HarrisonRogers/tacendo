import { Button } from '../ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog'
import type { ChatSummary } from './chatSidebar'

type DeleteChatDialogProps = {
  // Kept while the dialog animates closed, so its text doesn't blank out.
  chat: ChatSummary | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (id: string) => void
}

export default function DeleteChatDialog({ chat, open, onOpenChange, onConfirm }: DeleteChatDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="sm:max-w-sm">
        <div>
          <DialogTitle className="text-lg tracking-tight">Delete chat?</DialogTitle>
          <DialogDescription className="mt-2 break-words">
            “{chat?.title}” will be permanently deleted. This can’t be undone.
          </DialogDescription>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              if (chat) onConfirm(chat.id)
              onOpenChange(false)
            }}
          >Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
