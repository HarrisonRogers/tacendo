import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { AnimatePresence } from 'motion/react'
import { useAuthActions } from '@convex-dev/auth/react'
import { useAction, useConvexAuth, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '@convex/_generated/api'
import { disconnectWallet, loadAppKit, walletConfigured, walletSignIn } from '../../lib/wallet'
import ConvexAuthProvider, { convexConfigured } from './convexAuthProvider'
import type { LockSceneHandle } from './lockScene'
import SignInScreen, { type SignInStage } from './signInScreen'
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

// Name, code, and message of a sign-in failure, for the console.
function describeError(error: unknown) {
  if (!(error instanceof Error)) return { message: String(error) }
  const { code } = error as { code?: unknown }
  return { name: error.name, code, message: error.message }
}

// All loading phases share one LoadingScreen so it fades in once and fades out
// over whichever screen comes next. Signing in plays out on the lock: the key
// goes in before the wallet opens, then turns once the session exists, and the
// sign-in screen stays up until that finishes before fading to reveal the chat.
function WalletGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const { signIn, signOut } = useAuthActions()
  const requestChallenge = useAction(api.users.actions.signIn.challenge)
  const user = useQuery(api.users.queries.current.get, isAuthenticated ? {} : 'skip')
  const { resolvedTheme } = useTheme()
  const lockRef = useRef<LockSceneHandle>(null)
  const [stage, setStage] = useState<SignInStage>('idle')
  const [error, setError] = useState<string | null>(null)
  const loading = isLoading || (isAuthenticated && user === undefined)
  // Signed in, but still unlocking or waiting on the account to load.
  const unlocking = stage === 'verifying' || stage === 'unlocking'
    || (stage === 'unlocked' && (!isAuthenticated || user === undefined))
  const showSignIn = unlocking || (!loading && !isAuthenticated)

  // Ready for the next sign-in once this one has been revealed.
  useEffect(() => {
    if (stage === 'unlocked' && !showSignIn) setStage('idle')
  }, [stage, showSignIn])

  const startSignIn = async () => {
    setError(null)
    setStage('opening')
    // Loads the wallet picker while the key goes in.
    void loadAppKit(resolvedTheme).catch(() => {})
    await lockRef.current?.insert()
    setStage('wallet')
    try {
      const credentials = await walletSignIn(resolvedTheme, address => requestChallenge({ address }))
      if (!credentials) {
        await lockRef.current?.withdraw()
        setStage('idle')
        return
      }
      setStage('verifying')
      await signIn('solana', credentials)
    } catch (caught) {
      // Logged in production too, without the wallet address or signature,
      // since wallet and AppKit failures never reach the Convex logs.
      console.error('Wallet sign-in failed', describeError(caught))
      setError(signInError(caught))
      // Lets the next attempt pick a different wallet.
      await disconnectWallet()
      await lockRef.current?.withdraw()
      setStage('idle')
      return
    }
    setStage('unlocking')
    await lockRef.current?.unlock()
    setStage('unlocked')
  }

  const leave = async () => {
    await signOut().catch(() => {})
    await disconnectWallet()
  }

  let screen: ReactNode = null
  if (!loading && isAuthenticated && !showSignIn) {
    screen = user && user.status === 'active' ? children : (
      <GateScreen message="This account can’t be used. Sign out and sign in with your Solana wallet.">
        <button type="button" onClick={() => { void leave() }} className={buttonClass}>Sign out</button>
      </GateScreen>
    )
  }

  return (
    <>
      {screen}
      <AnimatePresence>
        {showSignIn && (
          <SignInScreen
            key="sign-in"
            stage={stage}
            error={error}
            onSignIn={() => { void startSignIn() }}
            lockRef={lockRef}
          />
        )}
      </AnimatePresence>
      <LoadingScreen show={loading && !showSignIn} />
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
