import { useQuery } from 'convex/react'
import { api } from '@convex/_generated/api'
import DefaultModelForm from './defaultModelForm'
import ThemeTabs from './themeTabs'
import LegalLinks from '../ui/legalLinks'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

type SettingsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  // The user's saved default model, or null for the app default.
  savedModel: string | null
}

export default function SettingsDialog({ open, onOpenChange, savedModel }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <div>
          <DialogTitle className="pr-8 text-xl tracking-tight">Settings</DialogTitle>
          <DialogDescription className="mt-2 text-muted-foreground">Your preferences for Tacendo.</DialogDescription>
        </div>
        <section aria-labelledby="theme-heading">
          <h3 id="theme-heading" className="text-sm font-medium text-foreground/90">Theme</h3>
          <p className="mt-1 text-sm text-muted-foreground">Saved on this device.</p>
          <ThemeTabs labelledBy="theme-heading" />
        </section>
        <DefaultModelSection savedModel={savedModel} />
        <section aria-labelledby="legal-heading">
          <h3 id="legal-heading" className="text-sm font-medium text-foreground/90">Legal</h3>
          <LegalLinks newTab className="mt-1 justify-start text-sm text-muted-foreground" />
        </section>
      </DialogContent>
    </Dialog>
  )
}

// Mounted only while the dialog is open, so the form starts from the latest
// saved value. The catalog is usually already loaded for the composer.
function DefaultModelSection({ savedModel }: { savedModel: string | null }) {
  const catalog = useQuery(api.models.queries.catalog.list)

  return (
    <section aria-labelledby="default-model-heading">
      <h3 id="default-model-heading" className="text-sm font-medium text-foreground/90">Default model</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Saved to your account and selected for new sessions. You can still switch models for any chat in the composer.
      </p>
      {catalog === undefined ? (
        <div className="mt-6 h-10 animate-pulse rounded-lg bg-accent" aria-busy />
      ) : !catalog?.models.length ? (
        <p role="alert" className="mt-6 text-sm text-red-700 dark:text-red-200">
          No chat models are currently available. They’ll appear here once they’re back.
        </p>
      ) : (
        <DefaultModelForm models={catalog.models} appDefault={catalog.defaultModel} saved={savedModel} />
      )}
    </section>
  )
}
