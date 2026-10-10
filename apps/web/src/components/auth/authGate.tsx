import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { useAuthActions } from '@convex-dev/auth/react'
import { useAction, useConvexAuth, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '@convex/_generated/api'
import { disconnectWallet, walletConfigured, walletSignIn } from '../../lib/wallet'
import ConvexAuthProvider, { convexConfigured } from './convexAuthProvider'
import ShinyText from '../effects/shinyText'
import { useTheme } from '../theme/themeProvider'
import SiteFooter from '../ui/siteFooter'

// Renders children only for a Convex Auth session signed in with a Solana
// wallet and an active user. This is a UX gate; /api/chat and Convex
// functions enforce access independently.
export default function AuthGate({ children }: { children: ReactNode }) {
  if (!walletConfigured || !convexConfigured) {
    return <GateScreen message="Sign-in is not configured yet. Add VITE_REOWN_PROJECT_ID and VITE_CONVEX_URL to the environment." />
  }
  return (
    <ConvexAuthProvider>
      <WalletGate>{children}</WalletGate>
    </ConvexAuthProvider>
  )
}

const buttonClass = 'mt-8 rounded-full border border-input bg-foreground/10 px-6 py-3 text-sm font-medium hover:bg-foreground/20 disabled:opacity-50'

function signInError(error: unknown) {
  return error instanceof ConvexError && typeof error.data === 'string'
    ? error.data
    : 'Sign-in didn’t finish. If you rejected it in your wallet, try again when you’re ready.'
}

// All loading phases share one LoadingScreen so it fades in once and fades out
// over whichever screen comes next.
function WalletGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const { signIn, signOut } = useAuthActions()
  const requestChallenge = useAction(api.users.actions.signIn.challenge)
  const user = useQuery(api.users.queries.current.get, isAuthenticated ? {} : 'skip')
  const { resolvedTheme } = useTheme()
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loading = isLoading || (isAuthenticated && user === undefined)

  const startSignIn = async () => {
    setSigningIn(true)
    setError(null)
    try {
      const credentials = await walletSignIn(resolvedTheme, address => requestChallenge({ address }))
      if (credentials) await signIn('solana', credentials)
    } catch (caught) {
      setError(signInError(caught))
      // Lets the next attempt pick a different wallet.
      await disconnectWallet()
    } finally {
      setSigningIn(false)
    }
  }

  const leave = async () => {
    await signOut().catch(() => {})
    await disconnectWallet()
  }

  let screen: ReactNode
  if (loading) {
    screen = null
  } else if (!isAuthenticated) {
    screen = (
      <GateScreen message="Sign in with your Solana wallet to start chatting.">
        <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
          By signing in, you agree to our <Link to="/terms" className="text-link underline underline-offset-4">Terms & conditions</Link>.
          {' '}Read our <Link to="/privacy" className="text-link underline underline-offset-4">Privacy policy</Link> for how your information is handled.
        </p>
        <button type="button" disabled={signingIn} onClick={() => { void startSignIn() }} className={buttonClass}>
          {signingIn ? 'Check your wallet…' : 'Sign in with Solana'}
        </button>
        {error && <p role="alert" className="mt-6 text-sm text-red-700 dark:text-red-200">{error}</p>}
      </GateScreen>
    )
  } else if (!user || user.status !== 'active') {
    screen = (
      <GateScreen message="This account can’t be used. Sign out and sign in with your Solana wallet.">
        <button type="button" onClick={() => { void leave() }} className={buttonClass}>Sign out</button>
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
