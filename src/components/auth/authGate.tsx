import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { usePrivy } from '@privy-io/react-auth'
import { useAction, useConvexAuth } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '../../../convex/_generated/api'
import { authConfigured } from './authProvider'
import ConvexAuthProvider, { convexConfigured } from './convexAuthProvider'
import ShinyText from '../effects/shinyText'
import SiteFooter from '../ui/siteFooter'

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

const buttonClass = 'mt-8 rounded-full border border-input bg-foreground/10 px-6 py-3 text-sm font-medium hover:bg-foreground/20'

type SyncState = { status: 'syncing' | 'ready' } | { status: 'error', message: string }

// Provisions the Convex user record once Convex accepts the session.
function useUserSync(active: boolean) {
  const sync = useAction(api.users.actions.profile.sync)
  const [state, setState] = useState<SyncState>({ status: 'syncing' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // Reset while inactive so a later sign-in never sees a stale 'ready'.
    setState({ status: 'syncing' })
    if (!active) return
    let cancelled = false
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
  }, [active, sync, attempt])

  return { state, retry: () => setAttempt(value => value + 1) }
}

// All loading phases share one LoadingScreen so it fades in once and fades out
// over whichever screen comes next.
function PrivyGate({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout } = usePrivy()
  const { isLoading, isAuthenticated } = useConvexAuth()
  const signedIn = ready && authenticated && user?.wallet?.chainType === 'solana'
  const { state, retry } = useUserSync(signedIn && isAuthenticated)
  const loading = !ready || (signedIn && (isLoading || (isAuthenticated && state.status === 'syncing')))

  let screen: ReactNode
  if (loading) {
    screen = null
  } else if (!authenticated) {
    screen = (
      <GateScreen message="Sign in with your Solana wallet to start chatting.">
        <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
          By signing in, you agree to our <Link to="/terms" className="text-link underline underline-offset-4">Terms & conditions</Link>.
          {' '}Read our <Link to="/privacy" className="text-link underline underline-offset-4">Privacy policy</Link> for how your information is handled.
        </p>
        <button type="button" onClick={() => login()} className={buttonClass}>Sign in with Solana</button>
      </GateScreen>
    )
  } else if (!signedIn) {
    screen = (
      <GateScreen message="This account has no linked Solana wallet. Sign out and sign in with a Solana wallet.">
        <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
      </GateScreen>
    )
  } else if (!isAuthenticated) {
    screen = (
      <GateScreen message="Your session couldn’t be verified. Sign out and sign in again.">
        <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
      </GateScreen>
    )
  } else if (state.status === 'error') {
    screen = (
      <GateScreen message={state.message}>
        <div className="flex gap-3">
          <button type="button" onClick={retry} className={buttonClass}>Retry</button>
          <button type="button" onClick={() => { void logout() }} className={buttonClass}>Sign out</button>
        </div>
      </GateScreen>
    )
  } else {
    screen = children
  }

  return (
    <>
      {screen}
      <LoadingScreen show={loading} />
    </>
  )
}

// Fades the wordmark in on mount, then fades the whole overlay out once loading
// ends so the next screen is revealed underneath.
function LoadingScreen({ show }: { show: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const [mounted, setMounted] = useState(show)
  if (show && !mounted) setMounted(true)

  useEffect(() => {
    const overlay = ref.current
    if (show || !overlay) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMounted(false)
      return
    }
    const fade = overlay.animate(
      [{ opacity: getComputedStyle(overlay).opacity }, { opacity: 0 }],
      { duration: 400, easing: 'ease-out', fill: 'forwards' },
    )
    fade.finished.then(() => setMounted(false), () => {})
    return () => fade.cancel()
  }, [show])

  if (!mounted) return null
  return (
    <main
      ref={ref}
      aria-hidden={!show}
      inert={!show}
      className="fixed inset-0 z-50 grid place-items-center bg-background data-[leaving]:pointer-events-none"
      data-leaving={show ? undefined : ''}
    >
      <p role="status" aria-label="Loading Tacendo" className="loading-enter font-heading text-4xl font-medium tracking-tight sm:text-5xl">
        <ShinyText
          text="Tacendo"
          speed={2}
          color="color-mix(in oklab, var(--foreground) 40%, var(--background))"
          shineColor="var(--brand)"
        />
      </p>
    </main>
  )
}

function GateScreen({ message, children }: { message: string, children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex shrink-0 items-center border-b border-border/50 px-5 py-4 sm:px-8">
        <Link to="/" className="font-heading text-lg font-medium tracking-tight">Tacendo</Link>
      </header>
      <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-6 py-8 text-center">
        <p role="status" className="text-muted-foreground">{message}</p>
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}
