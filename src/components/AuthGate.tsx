import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { usePrivy } from '@privy-io/react-auth'
import { authConfigured } from './AuthProvider'

// Renders children only for a Privy session created with a Solana wallet.
// This is a UX gate; /api/chat verifies the session token independently.
export default function AuthGate({ children }: { children: ReactNode }) {
  if (!authConfigured) {
    return <GateScreen message="Sign-in is not configured yet. Add VITE_PRIVY_APP_ID to the environment." />
  }
  return <PrivyGate>{children}</PrivyGate>
}

function PrivyGate({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout } = usePrivy()

  if (!ready) return <GateScreen message="Checking your session…" />

  if (!authenticated) {
    return (
      <GateScreen message="Sign in with your Solana wallet to start chatting.">
        <button
          type="button"
          onClick={() => login()}
          className="mt-8 rounded-full border border-white/15 bg-white/10 px-6 py-3 text-sm font-medium hover:bg-white/20"
        >
          Sign in with Solana
        </button>
      </GateScreen>
    )
  }

  if (user?.wallet?.chainType !== 'solana') {
    return (
      <GateScreen message="This account has no linked Solana wallet. Sign out and sign in with a Solana wallet.">
        <button
          type="button"
          onClick={() => { void logout() }}
          className="mt-8 rounded-full border border-white/15 bg-white/10 px-6 py-3 text-sm font-medium hover:bg-white/20"
        >
          Sign out
        </button>
      </GateScreen>
    )
  }

  return <>{children}</>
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
