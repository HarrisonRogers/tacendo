import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { usePrivy } from '@privy-io/react-auth'
import { useWallets } from '@privy-io/react-auth/solana'
import { z } from 'zod'
import LegalLinks from '../components/ui/legalLinks'

const searchSchema = z.object({
  state: z.string().regex(/^[0-9a-f-]{36}$/i).optional().catch(undefined),
  key: z.string().regex(/^[A-Za-z0-9_-]{87}$/).optional().catch(undefined),
  mode: z.enum(['login', 'logout']).default('login').catch('login'),
})

// Reuses the existing root AuthProvider and Solana-only wallet configuration.
// A fixed callback avoids open redirects. P-256 + HKDF + AES-GCM encrypt the
// access token for the native app's ephemeral key, preventing a different app
// that claims the same custom URL scheme from reading the returned session.
export const Route = createFileRoute('/mobile-auth')({
  validateSearch: searchSchema,
  ssr: 'data-only',
  head: () => ({ meta: [{ title: 'Tacendo — Mobile sign-in' }] }),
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

async function returnToApp(state: string, key: string, token: string | null) {
  const native = await crypto.subtle.importKey('raw', unbase64url(key), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: native }, ephemeral.privateKey, 256)
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  const encoder = new TextEncoder()
  const wrapping = await crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(state), info: encoder.encode('tacendo/mobile-auth/v1'),
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(state) }, wrapping, encoder.encode(JSON.stringify({ token })))
  const publicKey = await crypto.subtle.exportKey('raw', ephemeral.publicKey)
  const fragment = new URLSearchParams({ state, key: base64url(publicKey), iv: base64url(iv), ct: base64url(ct) })
  // Only ciphertext, never a readable token, travels through the URL handler.
  window.location.assign(`tacendo://auth#${fragment.toString()}`)
}

function MobileAuth() {
  const { state, key, mode } = Route.useSearch()
  const { ready, authenticated, login, logout, getAccessToken } = usePrivy()
  const { wallets } = useWallets()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pairing = Boolean(state && key)

  const complete = async () => {
    if (!state || !key || working) return
    setWorking(true)
    setError(null)
    try {
      let token: string | null = null
      if (mode === 'logout') {
        await Promise.allSettled(wallets.map(wallet => wallet.disconnect()))
        await logout()
      } else {
        token = await getAccessToken()
        if (!token) throw new Error('No session')
      }
      await returnToApp(state, key, token)
    } catch {
      setError('Unable to return to Tacendo. Reopen sign-in from the app and retry.')
    } finally { setWorking(false) }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-8 text-center text-foreground">
      <p className="mb-10 font-heading text-4xl tracking-tight">Tacendo</p>
      <p className="max-w-sm text-muted-foreground">
        {!pairing ? 'Start sign-in from the Tacendo iOS app.' : !ready ? 'Restoring your session…'
          : mode === 'logout' ? 'End this Privy session and return to the app.'
          : authenticated ? 'Continue with this wallet to connect your Tacendo mobile app.'
          : 'Connect the same Solana wallet you use on Tacendo web.'}
      </p>
      {pairing && ready && (
        <button type="button" disabled={working} onClick={() => {
          if (authenticated || mode === 'logout') void complete()
          else login()
        }} className="mt-8 rounded-full bg-primary px-6 py-3 text-primary-foreground disabled:opacity-50">
          {working ? 'Connecting…' : mode === 'logout' ? 'Sign out and return' : authenticated ? 'Continue in Tacendo' : 'Sign in with Solana'}
        </button>
      )}
      {error && <p role="alert" className="mt-6 text-sm text-destructive">{error}</p>}
      <footer className="mt-8 text-xs text-muted-foreground">
        <LegalLinks />
      </footer>
    </main>
  )
}
