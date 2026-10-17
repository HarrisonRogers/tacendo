import { useCallback, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from 'convex/react'
import { EyeOffIcon } from 'lucide-react'
import { api } from '@convex/_generated/api'
import { Skeleton } from '../ui/skeleton'
import { useWorkspaceAccess } from '../../hooks/useWorkspaceAccess'
import DecisionForm from './decisionForm'
import DecisionResult, { type DecisionEntry } from './decisionResult'

const buttonClass = 'rounded-full border border-input bg-foreground/10 px-6 py-2.5 text-sm font-medium text-foreground hover:bg-foreground/20'

function useDecisionModels() {
  return useQuery(api.models.queries.catalog.decisionModels)
}

function SignedInDecide({ getAccessToken }: { getAccessToken: () => Promise<string | null> }) {
  const models = useDecisionModels()
  // This page's decisions, newest first. Never saved.
  const [entries, setEntries] = useState<DecisionEntry[]>([])
  const onDecided = useCallback((entry: DecisionEntry) => setEntries(current => [entry, ...current]), [])
  if (models === undefined) return <Skeleton className="h-96 w-full rounded-2xl" />
  if (!models.length) {
    return <p role="status" className="text-sm text-muted-foreground">Decision models aren’t available right now. Check back soon.</p>
  }
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div>
        <DecisionForm models={models} getAccessToken={getAccessToken} onDecided={onDecided} />
        {/* Keep in sync with the decision model section of the security docs
            (src/components/docs/securityDocs.tsx) and src/server/decide.server.ts. */}
        <p className="mt-4 text-xs text-muted-foreground">
          Not end-to-end encrypted like chats.{' '}
          <Link to="/docs" hash="decisions" className="underline underline-offset-4 hover:text-foreground">Learn more</Link>
        </p>
      </div>
      <section aria-label="Decisions" aria-live="polite" className="grid gap-4">
        {entries.length
          ? entries.map(entry => <DecisionResult key={entry.id} entry={entry} />)
          : <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Answers appear here.</p>}
      </section>
    </div>
  )
}

function GuestDecide({ onConnectWallet }: { onConnectWallet: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-8 text-center">
      <p className="text-sm text-muted-foreground">Connect your wallet to use Decide.</p>
      <button type="button" onClick={onConnectWallet} className={`mt-5 ${buttonClass}`}>Connect wallet</button>
    </div>
  )
}

// The Decide page, shown in the workspace beside the chat sidebar
// (routes/_workspace/decide.tsx).
export default function DecidePanel() {
  const { getAccessToken, onConnectWallet } = useWorkspaceAccess()
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 md:py-10">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">Decide</h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-[15px] text-muted-foreground">Fast yes/no, pick-one or rating answers.</p>
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground"
          title="Decisions aren’t saved to your history. They’re gone when you reload or leave."
        >
          <EyeOffIcon className="size-3" aria-hidden="true" />
          Not saved
        </span>
      </div>
      <div className="mt-8">
        {onConnectWallet
          ? <GuestDecide onConnectWallet={onConnectWallet} />
          : <SignedInDecide getAccessToken={getAccessToken} />}
      </div>
    </div>
  )
}
