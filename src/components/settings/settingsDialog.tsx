import { useEffect, useState } from 'react'
import DefaultModelForm from './defaultModelForm'
import ThemeTabs from './themeTabs'
import LegalLinks from '../ui/legalLinks'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { getModels } from '../../functions/models'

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

type Catalog = Awaited<ReturnType<typeof getModels>>

// Mounted only while the dialog is open, so the catalog is fetched on open and
// the form starts from the latest saved value.
function DefaultModelSection({ savedModel }: { savedModel: string | null }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    setCatalog(null)
    void getModels().then(result => {
      if (!cancelled) setCatalog(result)
    }).catch(() => {
      if (!cancelled) setCatalog({ models: [], defaultModel: '', error: 'Unable to load models. Please retry.' })
    })
    return () => { cancelled = true }
  }, [retry])

  return (
    <section aria-labelledby="default-model-heading">
      <h3 id="default-model-heading" className="text-sm font-medium text-foreground/90">Default model</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Saved to your account and selected for new sessions. You can still switch models for any chat in the composer.
      </p>
      {!catalog ? (
        <div className="mt-6 h-10 animate-pulse rounded-lg bg-accent" aria-busy />
      ) : catalog.error ? (
        <div role="alert" className="mt-6 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-200">
          <p>{catalog.error}</p>
          <button
            type="button"
            onClick={() => setRetry(value => value + 1)}
            className="shrink-0 rounded-md px-2 py-1 underline underline-offset-4"
          >Retry</button>
        </div>
      ) : (
        <DefaultModelForm models={catalog.models} appDefault={catalog.defaultModel} saved={savedModel} />
      )}
    </section>
  )
}
