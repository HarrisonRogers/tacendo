import type { ReactNode } from 'react'
import { PrivyProvider } from '@privy-io/react-auth'
import { toSolanaWalletConnectors } from '@privy-io/react-auth/solana'
import { useTheme } from '../theme/themeProvider'

const PRIVY_APP_ID = (import.meta.env.VITE_PRIVY_APP_ID as string | undefined)?.trim()

export const authConfigured = Boolean(PRIVY_APP_ID)

// Sign-in is limited to existing Solana wallets. Also disable other login
// methods in the Privy dashboard; the client config alone does not enforce it.
export default function AuthProvider({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme()
  if (!PRIVY_APP_ID) return <>{children}</>
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ['wallet'],
        legal: {
          termsAndConditionsUrl: '/terms',
          privacyPolicyUrl: '/privacy',
        },
        appearance: {
          walletChainType: 'solana-only',
          theme: resolvedTheme,
          // Phantom first; other installed Solana wallets follow.
          walletList: ['phantom', 'detected_solana_wallets', 'solflare', 'backpack'],
        },
        externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
        embeddedWallets: {
          ethereum: { createOnLogin: 'off' },
          solana: { createOnLogin: 'off' },
        },
      }}
    >
      {children}
    </PrivyProvider>
  )
}
