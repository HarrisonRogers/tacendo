import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { ConvexHttpClient } from 'convex/browser'
import { ConvexError } from 'convex/values'
import { z } from 'zod'
import { api } from '@convex/_generated/api'
import { useTheme } from '../components/theme/themeProvider'
import LegalLinks from '../components/ui/legalLinks'
import { captureError } from '../lib/analytics'
import { seo } from '../lib/seo'
import { disconnectWallet, walletConfigured, walletSignIn } from '../lib/wallet'

const searchSchema = z.object({
  state: z.string().regex(/^[0-9a-f-]{36}$/i).optional().catch(undefined),
  key: z.string().regex(/^[A-Za-z0-9_-]{87}$/).optional().catch(undefined),
  mode: z.enum(['login', 'logout']).default('login').catch('login'),
})

// Signs the native app in with a wallet through the same AppKit picker as the
// web app, then creates a separate Convex Auth session for the app; the
// browser itself stays signed out. A fixed callback avoids open redirects.
// P-256 + HKDF + AES-GCM encrypt the session tokens for the native app's
// ephemeral key, preventing a different app that claims the same custom URL
// scheme from reading the returned session.
export const Route = createFileRoute('/mobile-auth')({
  validateSearch: searchSchema,
  ssr: 'data-only',
  head: () => seo({ title: 'Mobile sign-in', path: '/mobile-auth', noindex: true }),
  component: MobileAuth,
})

function base64url(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unbase64url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const decoded = atob(base64 + '='.repeat((4 - base64.length % 4) % 4))
  return Uint8Array.from(decoded, character => character.charCodeAt(0))
}

type SessionTokens = { token: string, refreshToken: string }

async function returnToApp(state: string, key: string, tokens: SessionTokens | null) {
  const native = await crypto.subtle.importKey('raw', unbase64url(key), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: native }, ephemeral.privateKey, 256)
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  const encoder = new TextEncoder()
  const wrapping = await crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(state), info: encoder.encode('tacendo/mobile-auth/v1'),
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(state) }, wrapping, encoder.encode(JSON.stringify(tokens ?? { token: null })))
  const publicKey = await crypto.subtle.exportKey('raw', ephemeral.publicKey)
  const fragment = new URLSearchParams({ state, key: base64url(publicKey), iv: base64url(iv), ct: base64url(ct) })
  // Only ciphertext, never a readable token, travels through the URL handler.
  window.location.assign(`tacendo://auth#${fragment.toString()}`)
}

const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL as string | undefined)?.trim()

// Signs in with the wallet and returns a new session's tokens. Called without
// the browser's Convex Auth provider, so nothing is stored in this browser.
async function createAppSession(themeMode: 'light' | 'dark'): Promise<SessionTokens | null> {
  const convex = new ConvexHttpClient(CONVEX_URL!)
  const credentials = await walletSignIn(
    themeMode,
    address => convex.action(api.users.actions.signIn.challenge, { address }),
  )
  if (!credentials) return null
  const result = await convex.action(api.auth.signIn, { provider: 'solana', params: credentials })
  if (!result.tokens) throw new Error('No session')
  return result.tokens
}

function MobileAuth() {
  const { state, key, mode } = Route.useSearch()
  const { resolvedTheme } = useTheme()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pairing = Boolean(state && key)
  const configured = walletConfigured && Boolean(CONVEX_URL)

  const complete = async () => {
    if (!state || !key || working) return
    setWorking(true)
    setError(null)
    try {
      let tokens: SessionTokens | null = null
      if (mode === 'logout') {
        // The app ends its own session; this only forgets the wallet here.
        await disconnectWallet()
      } else {
        tokens = await createAppSession(resolvedTheme)
        // Closed the wallet picker without connecting.
        if (!tokens) return
      }
      await returnToApp(state, key, tokens)
    } catch (caught) {
      captureError(caught, 'mobile_sign_in')
      setError(caught instanceof ConvexError && typeof caught.data === 'string'
        ? caught.data
        : 'Unable to sign in. If you rejected it in your wallet, try again, or reopen sign-in from the app.')
      await disconnectWallet()
    } finally { setWorking(false) }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-8 text-center text-foreground">
      <p className="mb-10 font-heading text-4xl tracking-tight">Tacendo</p>
      <p className="max-w-sm text-muted-foreground">
        {!configured ? 'Sign-in is not configured yet.'
          : !pairing ? 'Start sign-in from the Tacendo iOS app.'
          : mode === 'logout' ? 'Disconnect your wallet here and return to the app.'
          : 'Connect the same Solana wallet you use on Tacendo web.'}
      </p>
      {configured && pairing && (
        <button type="button" disabled={working} onClick={() => { void complete() }} className="mt-8 rounded-full bg-primary px-6 py-3 text-primary-foreground disabled:opacity-50">
          {working ? 'Check your wallet…' : mode === 'logout' ? 'Disconnect and return' : 'Sign in with Solana'}
        </button>
      )}
      {error && <p role="alert" className="mt-6 text-sm text-destructive">{error}</p>}
      <footer className="mt-8 text-xs text-muted-foreground">
        <LegalLinks />
      </footer>
    </main>
  )
}
