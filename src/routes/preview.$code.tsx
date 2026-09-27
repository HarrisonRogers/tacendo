import { useState, type SubmitEvent } from 'react'
import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
import Workspace from '../components/chat/workspace'
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount'
import { checkPreviewCode, unlockPreview } from '../functions/preview'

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
      { title: 'Preview — Private AI' },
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
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      const { info } = await unlockPreview({ data: { code, password } })
      if (info) onUnlock(info)
      else setError('Incorrect password.')
    } catch {
      setError('Unable to unlock the preview. Please retry.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="grid h-dvh place-items-center bg-[#120f17] px-6 text-zinc-100">
      <form onSubmit={event => { void submit(event) }} className="w-full max-w-sm">
        <h1 className="font-heading text-2xl font-medium tracking-tight">Workspace preview</h1>
        <p className="mt-2 text-sm text-zinc-400">Development only. Enter the preview password to continue.</p>
        <label htmlFor="preview-password" className="mt-6 block text-xs font-medium text-zinc-500">Password</label>
        <input
          id="preview-password"
          type="password"
          autoComplete="off"
          autoFocus
          required
          value={password}
          onChange={event => setPassword(event.target.value)}
          className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-[#242129] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-white/30"
        />
        {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
        <button
          type="submit"
          disabled={pending || !password}
          className="mt-6 h-10 w-full rounded-full border border-white/15 bg-white/10 text-sm font-medium hover:bg-white/20 disabled:opacity-40"
        >
          {pending ? 'Checking…' : 'Open preview'}
        </button>
      </form>
    </main>
  )
}
