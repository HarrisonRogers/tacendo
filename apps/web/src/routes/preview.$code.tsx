import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
import Workspace from '../components/chat/workspace/workspace'
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount'
import { checkPreviewCode, unlockPreview, unlockPreviewForm } from '../functions/preview'

// Dev-only preview of the workspace without wallet sign-in, for UI testing.
// Open /preview/$PREVIEW_ROUTE_CODE and enter PREVIEW_PASSWORD from .env.local.
export const Route = createFileRoute('/preview/$code')({
  ssr: 'data-only',
  loader: async ({ params }) => {
    const { valid } = await checkPreviewCode({ data: { code: params.code } })
    if (!valid) throw notFound()
  },
  head: () => ({
    meta: [
      { title: 'Preview — Tacendo' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: Preview,
})

type WorkspaceInfo = { description: string, inferenceConnected: boolean }

const PREVIEW_ADDRESS = 'Preview1111111111111111111111111111111111111'

function Preview() {
  const { code } = Route.useParams()
  const navigate = useNavigate()
  const [info, setInfo] = useState<WorkspaceInfo | null>(null)

  if (!info) return <PreviewUnlock code={code} onUnlock={setInfo} />

  const account: WorkspaceAccount = {
    address: PREVIEW_ADDRESS,
    onSignOut: async () => { await navigate({ to: '/' }) },
  }

  return (
    <Workspace
      description={info.description}
      inferenceConnected={info.inferenceConnected}
      getAccessToken={async () => null}
      account={account}
      chatDisabledReason="Preview mode skips sign-in, so sending messages is turned off."
    />
  )
}

function PreviewUnlock({ code, onUnlock }: { code: string, onUnlock: (info: WorkspaceInfo) => void }) {
  const form = useForm({
    defaultValues: { password: '' },
    validators: {
      onSubmit: unlockPreviewForm,
      // The server's password check is the async submit validator, so a wrong
      // password surfaces as a form error. Runs only once the schema passes.
      onSubmitAsync: async ({ value }) => {
        try {
          const { info } = await unlockPreview({ data: { code, password: value.password } })
          if (!info) return 'Incorrect password.'
          onUnlock(info)
        } catch {
          return 'Unable to unlock the preview. Please retry.'
        }
      },
    },
  })

  return (
    <main className="grid h-dvh place-items-center bg-background px-6 text-foreground">
      <form
        onSubmit={event => {
          event.preventDefault()
          void form.handleSubmit()
        }}
        className="w-full max-w-sm"
      >
        <h1 className="font-heading text-2xl font-medium tracking-tight">Workspace preview</h1>
        <p className="mt-2 text-sm text-muted-foreground">Development only. Enter the preview password to continue.</p>
        <form.Field name="password">
          {field => (
            <>
              <label htmlFor={field.name} className="mt-6 block text-xs font-medium text-muted-foreground/75">Password</label>
              <input
                id={field.name}
                name={field.name}
                type="password"
                autoComplete="off"
                autoFocus
                required
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={event => field.handleChange(event.target.value)}
                className="mt-2 h-10 w-full rounded-lg border border-border bg-secondary px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {field.state.meta.errors[0] && (
                <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-200">{field.state.meta.errors[0].message}</p>
              )}
            </>
          )}
        </form.Field>
        <form.Subscribe selector={state => [state.isSubmitting, state.values.password, state.errors] as const}>
          {([isSubmitting, password, errors]) => {
            const error = errors.find(e => typeof e === 'string')
            return (
              <>
                {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-200">{error}</p>}
                <button
                  type="submit"
                  disabled={isSubmitting || !password}
                  className="mt-6 h-10 w-full rounded-full border border-input bg-foreground/10 text-sm font-medium hover:bg-foreground/20 disabled:opacity-40"
                >
                  {isSubmitting ? 'Checking…' : 'Open preview'}
                </button>
              </>
            )
          }}
        </form.Subscribe>
      </form>
    </main>
  )
}
