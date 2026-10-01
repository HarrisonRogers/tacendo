import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'

export type BillingConfig = FunctionReturnType<typeof api.billing.queries.config.get>
export type BillingNetworkConfig = BillingConfig['networks'][number]
export type BillingNetwork = BillingNetworkConfig['network']
export type BillingAsset = BillingNetworkConfig['tokens'][number]['asset']
export type SolanaNetworkConfig = BillingNetworkConfig & { network: 'solana:mainnet' | 'solana:devnet' }

const NANOS_PER_CENT = 10_000_000n

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

// Display only: amounts are rounded down to the cent, never used for
// arithmetic. A balance under a cent shows as "< $0.01" rather than "$0.00".
export function formatUsd(nanos: bigint) {
  if (nanos > 0n && nanos < NANOS_PER_CENT) return '< $0.01'
  const cents = nanos / NANOS_PER_CENT
  return usd.format(Number(cents) / 100)
}

// Share of the latest top-up already spent, from 0 to 1: the usage bar's
// fill. Credit added without a payment (or before top-ups were tracked)
// counts as unspent.
export function usedFraction(available: bigint, topUpBalance: bigint | null) {
  if (available <= 0n) return 1
  if (topUpBalance === null || topUpBalance <= available) return 0
  return Number(((topUpBalance - available) * 10_000n) / topUpBalance) / 10_000
}

export function isSolanaNetwork(config: BillingNetworkConfig): config is SolanaNetworkConfig {
  return config.family === 'solana'
}

export const NETWORK_LABELS: Record<BillingNetwork, string> = {
  'solana:mainnet': 'Solana',
  'solana:devnet': 'Solana devnet',
  'eip155:1': 'Ethereum',
  'eip155:11155111': 'Sepolia',
}

export function explorerUrl(network: BillingNetwork, transactionId: string) {
  switch (network) {
    case 'solana:mainnet': return `https://explorer.solana.com/tx/${transactionId}`
    case 'solana:devnet': return `https://explorer.solana.com/tx/${transactionId}?cluster=devnet`
    case 'eip155:1': return `https://etherscan.io/tx/${transactionId}`
    case 'eip155:11155111': return `https://sepolia.etherscan.io/tx/${transactionId}`
  }
}

// Token amount like "12.5" to base units (6 decimals) without floats.
export function toBaseUnits(amount: string, decimals: number) {
  const [whole, fraction = ''] = amount.trim().split('.')
  return BigInt(whole + fraction.padEnd(decimals, '0').slice(0, decimals))
}
