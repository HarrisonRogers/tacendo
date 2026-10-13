import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { AnimatePresence } from 'motion/react'
import { useAuthActions } from '@convex-dev/auth/react'
import { useAction, useConvexAuth, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '@convex/_generated/api'
import { captureError, identifyUser, resetAnalytics } from '../../lib/analytics'
import { disconnectWallet, loadAppKit, walletConfigured, walletSignIn } from '../../lib/wallet'
import ConvexAuthProvider, { convexConfigured, hasStoredSession } from './convexAuthProvider'
import type { LockSceneHandle } from './lockScene'
import SignInScreen, { type SignInStage } from './signInScreen'
import { useTheme } from '../theme/themeProvider'
import SiteFooter from '../ui/siteFooter'

type AuthGateProps = {
  // Shown for a Convex Auth session signed in with a Solana wallet and an
  // active user.
  children: ReactNode
  // Shown while a session this browser holds, and its account, load.
  loading: ReactNode
  // Shown to a visitor who isn't signed in. `connect` opens wallet sign-in.
  guest: (connect: () => void) => ReactNode
}

// Picks what to show for the session, and runs wallet sign-in. This is a UX
// gate; /api/chat and Convex functions enforce access independently.
export default function AuthGate(props: AuthGateProps) {
  if (!walletConfigured || !convexConfigured) {
    return <GateScreen message="Sign-in is not configured yet. Add VITE_REOWN_PROJECT_ID and VITE_CONVEX_URL to the environment." />
  }
  return (
    <ConvexAuthProvider>
      <WalletGate {...props} />
    </ConvexAuthProvider>
  )
}

const buttonClass = 'mt-8 rounded-full border border-input bg-foreground/10 px-6 py-3 text-sm font-medium hover:bg-foreground/20 disabled:opacity-50'

function signInError(error: unknown) {
  return error instanceof ConvexError && typeof error.data === 'string'
    ? error.data
    : 'Sign-in didn’t finish. If you rejected it in your wallet, try again when you’re ready.'
}

// A browser without a stored session starts as a visitor straight away,
// without waiting on the network. Signing in plays out on the lock, over the
// page: the key goes in before the wallet opens, then turns once the session
// exists, and the sign-in screen stays up until the account has loaded
// before fading to reveal the chat.
function WalletGate({ children, loading: loadingScreen, guest }: AuthGateProps) {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const { signIn, signOut } = useAuthActions()
  const requestChallenge = useAction(api.users.actions.signIn.challenge)
  const user = useQuery(api.users.queries.current.get, isAuthenticated ? {} : 'skip')
  const { resolvedTheme } = useTheme()
  const lockRef = useRef<LockSceneHandle>(null)
  const [stage, setStage] = useState<SignInStage>('idle')
  const [error, setError] = useState<string | null>(null)
  // Opened from the page; closed by the visitor, or once signed in.
  const [signInOpen, setSignInOpen] = useState(false)
  // Read once: whether there's a session worth waiting for.
  const [storedSession] = useState(hasStoredSession)
  const loading = (isLoading && storedSession) || (isAuthenticated && user === undefined)
  // Signed in, but still unlocking or waiting on the account to load.
  const unlocking = stage === 'verifying' || stage === 'unlocking'
    || (stage === 'unlocked' && (!isAuthenticated || user === undefined))
  const showSignIn = signInOpen || unlocking
  const userId = user?._id

  useEffect(() => {
    if (userId) identifyUser(userId)
  }, [userId])

  // Closes the sign-in screen once the account has loaded behind it, ready
  // for the next sign-in.
  useEffect(() => {
    if (stage !== 'unlocked' || unlocking) return
    setStage('idle')
    setSignInOpen(false)
  }, [stage, unlocking])

  const connect = useCallback(() => {
    setError(null)
    setSignInOpen(true)
  }, [])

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
      if (import.meta.env.DEV) console.error('Wallet sign-in failed', caught)
      captureError(caught, 'sign_in')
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
    resetAnalytics()
  }

  let screen: ReactNode
  if (loading) {
    screen = loadingScreen
  } else if (!isAuthenticated) {
    screen = guest(connect)
  } else if (user && user.status === 'active') {
    screen = children
  } else {
    screen = (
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
            onClose={() => {
              setError(null)
              setSignInOpen(false)
            }}
            lockRef={lockRef}
          />
        )}
      </AnimatePresence>
    </>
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
