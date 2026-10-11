import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { hasStoredSession } from '../auth/convexAuthProvider'
import SiteFooter from '../ui/siteFooter'
import SadLock from './sadLock'

const linkClass = 'inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[15px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none'

export default function NotFoundPage() {
  // The server can't see the session, so it renders the signed-out label and
  // the browser corrects it after hydration.
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => {
    setSignedIn(hasStoredSession())
  }, [])

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <SadLock className="size-32 sm:size-40" />
        <h1 className="mt-8 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
          Why are you here?
        </h1>
        <p className="mt-3 max-w-sm text-[15px] leading-7 text-muted-foreground">
          This page doesn’t exist. Even we couldn’t find it, and we’re good at keeping secrets.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className={`${linkClass} border border-input bg-foreground/10 text-foreground hover:bg-foreground/20`}
          >
            Go home
          </Link>
          <Link
            to="/chat"
            className={`${linkClass} bg-primary text-primary-foreground hover:bg-primary/85`}
          >
            {signedIn ? 'Back to chatting' : 'Start chatting'}
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
