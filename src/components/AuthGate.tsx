import { useEffect, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { usePrivy } from '@privy-io/react-auth'
import { useAction, useConvexAuth } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '../../convex/_generated/api'
import { authConfigured } from './AuthProvider'
import ConvexAuthProvider, { convexConfigured } from './ConvexAuthProvider'
import ShinyText from './ShinyText'

// Renders children only for a Privy session created with a Solana wallet and
// an active, provisioned Convex user. This is a UX gate; /api/chat and Convex
// functions enforce access independently.
export default function AuthGate({ children }: { children: ReactNode }) {
  if (!authConfigured || !convexConfigured) {
    return <GateScreen message="Sign-in is not configured yet. Add VITE_PRIVY_APP_ID and VITE_CONVEX_URL to the environment." />
  }
  return (
    <ConvexAuthProvider>
      <PrivyGate>{children}</PrivyGate>
    </ConvexAuthProvider>
  )
}

const buttonClass = 'mt-8 rounded-full border border-white/15 bg-white/10 px-6 py-3 text-sm font-medium hover:bg-white/20'

function PrivyGate({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout } = usePrivy()

  if (!ready) return <LoadingScreen />

  if (!authenticated) {
    return (
      <GateScreen message="Sign in with your Solana wallet to start chatting.">
        <button type="button" onClick={() => login()} className={buttonClass}>Sign in with Solana</button>
      </GateScreen>
    )
  }

  if (user?.wallet?.chainType !== 'solana') {
    return (
      <GateScreen message="This account has no linked Solana wallet. Sign out and sign in with a Solana wallet.">
        <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
      </GateScreen>
    )
  }

  return <UserSync>{children}</UserSync>
}

// Waits for Convex to accept the session, then provisions the user record.
function UserSync({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const { logout } = usePrivy()
  const sync = useAction(api.users.sync)
  const [state, setState] = useState<{ status: 'syncing' | 'ready' } | { status: 'error', message: string }>({ status: 'syncing' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    setState({ status: 'syncing' })
    sync().then(() => {
      if (!cancelled) setState({ status: 'ready' })
    }).catch((error: unknown) => {
      if (cancelled) return
      const message = error instanceof ConvexError && typeof error.data === 'string'
        ? error.data
        : 'Unable to set up your account. Please retry.'
      setState({ status: 'error', message })
    })
    return () => { cancelled = true }
  }, [isAuthenticated, sync, attempt])

  if (isLoading) return <LoadingScreen />

  if (!isAuthenticated) {
    return (
      <GateScreen message="Your session couldn’t be verified. Sign out and sign in again.">
        <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
      </GateScreen>
    )
  }

  if (state.status === 'syncing') return <LoadingScreen />

  if (state.status === 'error') {
    return (
      <GateScreen message={state.message}>
        <div className="flex gap-3">
          <button type="button" onClick={() => setAttempt(value => value + 1)} className={buttonClass}>Retry</button>
          <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
        </div>
      </GateScreen>
    )
  }

  return <>{children}</>
}

function LoadingScreen() {
  return (
    <main className="grid h-dvh place-items-center bg-[#120f17]">
      <p role="status" aria-label="Loading Private AI" className="font-heading text-4xl font-medium tracking-tight sm:text-5xl">
        <ShinyText text="Private AI" speed={2} color="#6b6574" shineColor="#ffffff" />
      </p>
    </main>
  )
}

function GateScreen({ message, children }: { message: string, children?: ReactNode }) {
  return (
    <main className="flex h-dvh flex-col bg-[#120f17] text-zinc-100">
      <header className="flex shrink-0 items-center border-b border-white/5 px-5 py-4 sm:px-8">
        <Link to="/" className="font-heading text-lg font-medium tracking-tight">Private AI</Link>
      </header>
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
        <p role="status" className="text-zinc-400">{message}</p>
        {children}
      </div>
    </main>
  )
}
