import { useEffect, useState } from 'react'
import DefaultModelForm from './defaultModelForm'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { getPhalaModels } from '../../functions/models'

type SettingsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  // The user's saved default model, or null for the app default.
  savedModel: string | null
}

export default function SettingsDialog({ open, onOpenChange, savedModel }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dark max-h-[calc(100dvh-2rem)] overflow-y-auto bg-[#1a1720] text-zinc-100 ring-white/10 sm:max-w-md">
        <div>
          <DialogTitle className="pr-8 text-xl tracking-tight text-zinc-100">Settings</DialogTitle>
          <DialogDescription className="mt-2 text-zinc-400">Preferences saved to your account.</DialogDescription>
        </div>
        <DefaultModelSection savedModel={savedModel} />
      </DialogContent>
    </Dialog>
  )
}

type Catalog = Awaited<ReturnType<typeof getPhalaModels>>

// Mounted only while the dialog is open, so the catalog is fetched on open and
// the form starts from the latest saved value.
function DefaultModelSection({ savedModel }: { savedModel: string | null }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    setCatalog(null)
    void getPhalaModels().then(result => {
      if (!cancelled) setCatalog(result)
    }).catch(() => {
      if (!cancelled) setCatalog({ models: [], defaultModel: '', error: 'Unable to load Phala models. Please retry.' })
    })
    return () => { cancelled = true }
  }, [retry])

  return (
    <section aria-labelledby="default-model-heading">
      <h3 id="default-model-heading" className="text-sm font-medium text-zinc-200">Default model</h3>
      <p className="mt-1 text-sm text-zinc-400">
        Selected for new sessions. You can still switch models for any chat in the composer.
      </p>
      {!catalog ? (
        <div className="mt-6 h-10 animate-pulse rounded-lg bg-white/[0.06]" aria-busy />
      ) : catalog.error ? (
        <div role="alert" className="mt-6 flex items-center justify-between gap-3 text-sm text-red-200">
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
