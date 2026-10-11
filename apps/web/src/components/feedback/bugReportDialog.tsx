import BugReportForm from './bugReportForm'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

type BugReportDialogProps = {
  open: boolean
  getAccessToken: () => Promise<string | null>
  onOpenChange: (open: boolean) => void
}

// The form is mounted only while the dialog is open, so each report starts empty.
export default function BugReportDialog({ open, getAccessToken, onOpenChange }: BugReportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <div>
          <DialogTitle className="pr-8 text-xl tracking-tight">Report a bug</DialogTitle>
          <DialogDescription className="mt-2 text-muted-foreground">Tell us what went wrong and we’ll look into it.</DialogDescription>
        </div>
        <BugReportForm getAccessToken={getAccessToken} onSent={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
