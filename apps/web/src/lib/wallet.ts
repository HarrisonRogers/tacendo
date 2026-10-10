import type { AppKit } from '@reown/appkit'
import type { Provider as SolanaProvider } from '@reown/appkit-adapter-solana'

// Wallet connections go through Reown AppKit: browser-extension wallets
// connect directly, everything else over WalletConnect. AppKit is loaded on
// first use in the browser only, so it stays out of SSR and the landing page.
// It only connects wallets; sessions come from Convex Auth (convex/auth.ts).

const PROJECT_ID = (import.meta.env.VITE_REOWN_PROJECT_ID as string | undefined)?.trim()

export const walletConfigured = Boolean(PROJECT_ID)

export type ThemeMode = 'light' | 'dark'

let appKit: Promise<AppKit> | undefined

export function loadAppKit(themeMode: ThemeMode): Promise<AppKit> {
  if (!PROJECT_ID) return Promise.reject(new Error('VITE_REOWN_PROJECT_ID is not set.'))
  appKit ??= (async () => {
    const [{ createAppKit }, { SolanaAdapter }, { solana, solanaDevnet }] = await Promise.all([
      import('@reown/appkit'),
      import('@reown/appkit-adapter-solana'),
      import('@reown/appkit/networks'),
    ])
    const origin = window.location.origin
    return createAppKit({
      projectId: PROJECT_ID,
      adapters: [new SolanaAdapter()],
      // Devnet is only used to pay in billing test mode.
      networks: [solana, solanaDevnet],
      defaultNetwork: solana,
      metadata: {
        name: 'Tacendo',
        description: 'Private AI chat',
        url: origin,
        icons: [`${origin}/favicon.svg`],
      },
      themeMode,
      termsConditionsUrl: `${origin}/terms`,
      privacyPolicyUrl: `${origin}/privacy`,
      // Existing wallets only. Email and social login would create
      // Reown-hosted wallets, and the rest are wallet extras we don't offer.
      // Turn them off in the Reown dashboard too, which can override these.
      features: {
        email: false,
        socials: false,
        analytics: false,
        onramp: false,
        swaps: false,
        send: false,
        receive: false,
        history: false,
        pay: false,
      },
    })
  })()
  appKit.catch(() => { appKit = undefined })
  return appKit
}

// Opens the wallet picker and resolves with the connected Solana address, or
// null if the picker is closed without connecting.
export async function connectWallet(kit: AppKit): Promise<string | null> {
  const connected = kit.getAddress('solana')
  if (connected) return connected
  await kit.open({ view: 'Connect', namespace: 'solana' })
  return await new Promise(resolve => {
    let settled = false
    const unsubscribers: (() => void)[] = []
    const finish = (address: string | null) => {
      if (settled) return
      settled = true
      unsubscribers.forEach(unsubscribe => unsubscribe())
      if (address && kit.getState().open) void kit.close()
      resolve(address)
    }
    unsubscribers.push(kit.subscribeAccount(account => {
      if (account.isConnected && account.address) finish(account.address)
    }, 'solana'))
    unsubscribers.push(kit.subscribeState(state => {
      if (!state.open) finish(kit.getAddress('solana') ?? null)
    }))
    if (settled) unsubscribers.forEach(unsubscribe => unsubscribe())
  })
}

export function solanaProvider(kit: AppKit) {
  const provider = kit.getProvider<SolanaProvider>('solana')
  if (!provider) throw new Error('No Solana wallet is connected.')
  return provider
}

// Signs and sends a serialized transaction (from lib/solanaTransfer.ts) with
// the connected wallet and returns its base58 signature. AppKit is switched to
// the payment's cluster first so WalletConnect wallets send it there.
export async function sendTransaction(
  kit: AppKit,
  wireTransaction: Uint8Array,
  network: 'solana:mainnet' | 'solana:devnet',
): Promise<string> {
  const [{ VersionedTransaction }, { solana, solanaDevnet }] = await Promise.all([
    import('@solana/web3.js'),
    import('@reown/appkit/networks'),
  ])
  await kit.switchNetwork(network === 'solana:devnet' ? solanaDevnet : solana)
  return await solanaProvider(kit).signAndSendTransaction(VersionedTransaction.deserialize(wireTransaction))
}

export async function disconnectWallet() {
  if (!appKit) return
  const kit = await appKit.catch(() => null)
  await kit?.disconnect('solana').catch(() => {})
}

function bytesToBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

export type WalletCredentials = { address: string, challenge: string, signature: string }

// Has the wallet sign the server's sign-in message for `address`. The result
// goes to Convex Auth's signIn("solana", ...), which checks it (see
// convex/users/lib/solanaSignIn.ts).
export async function signInCredentials(
  kit: AppKit,
  address: string,
  requestChallenge: (address: string) => Promise<{ message: string, challenge: string }>,
): Promise<WalletCredentials> {
  const { message, challenge } = await requestChallenge(address)
  const signature = await solanaProvider(kit).signMessage(new TextEncoder().encode(message))
  return { address, challenge, signature: bytesToBase64(signature) }
}

// Picks a wallet and signs the sign-in message. Null if the user closes the
// picker; throws if they reject the signature or something fails.
export async function walletSignIn(
  themeMode: ThemeMode,
  requestChallenge: (address: string) => Promise<{ message: string, challenge: string }>,
): Promise<WalletCredentials | null> {
  const kit = await loadAppKit(themeMode)
  kit.setThemeMode(themeMode)
  const address = await connectWallet(kit)
  if (!address) return null
  return await signInCredentials(kit, address, requestChallenge)
}
