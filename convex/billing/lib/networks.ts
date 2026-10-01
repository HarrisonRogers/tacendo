import type { Infer } from "convex/values";
import type { billingAsset, billingNetwork } from "../schemas/billingSchema";

export type BillingNetwork = Infer<typeof billingNetwork>;
export type BillingAsset = Infer<typeof billingAsset>;

type NetworkSpec = {
  testnet: boolean;
  // Official token mints.
  tokens: Partial<Record<BillingAsset, string>>;
  // How often and how long to wait for a submitted transaction to finalize.
  verify: { delayMs: number; maxAttempts: number };
};

// Solana finalizes in ~15s. Tether publishes no testnet USDT, so testnets
// take USDC only.
const NETWORKS: Record<BillingNetwork, NetworkSpec> = {
  "solana:mainnet": {
    testnet: false,
    tokens: {
      USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    },
    verify: { delayMs: 10_000, maxAttempts: 30 },
  },
  // Circle's test USDC (faucet.circle.com).
  "solana:devnet": {
    testnet: true,
    tokens: { USDC: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" },
    verify: { delayMs: 10_000, maxAttempts: 30 },
  },
};

// Every accepted token has 6 decimals: one base unit is $0.000001, or 1,000
// USD nanos.
export const TOKEN_DECIMALS = 6;
export const USD_NANOS_PER_BASE_UNIT = 1_000n;

// Only an explicit "testnet" switches a deployment to test networks, so a
// missing or mistyped value can never make production accept test coins.
export function billingMode(): "mainnet" | "testnet" {
  return process.env.BILLING_NETWORK_MODE?.trim() === "testnet" ? "testnet" : "mainnet";
}

export function verifySchedule(network: BillingNetwork) {
  return NETWORKS[network].verify;
}

// The token's address on a network, or null if it is not accepted there.
export function tokenAddress(network: BillingNetwork, asset: BillingAsset) {
  return NETWORKS[network].tokens[asset] ?? null;
}

// Networks this deployment accepts payments on (configured or not).
export function acceptedNetworks(): BillingNetwork[] {
  const testnet = billingMode() === "testnet";
  return (Object.keys(NETWORKS) as BillingNetwork[]).filter(
    (network) => NETWORKS[network].testnet === testnet,
  );
}

export function isAccepted(network: BillingNetwork, asset: BillingAsset) {
  return acceptedNetworks().includes(network) && tokenAddress(network, asset) !== null;
}

// Assets accepted on a network, with their addresses.
export function networkTokens(network: BillingNetwork) {
  return (Object.entries(NETWORKS[network].tokens) as [BillingAsset, string][]).map(
    ([asset, address]) => ({ asset, address }),
  );
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

// Canonical form of a transaction ID, or null if malformed.
export function normalizeTransactionId(id: string) {
  const value = id.trim();
  return BASE58.test(value) && value.length >= 64 && value.length <= 88 ? value : null;
}

// Canonical form of a wallet address, or null if malformed.
export function normalizeAddress(address: string) {
  const value = address.trim();
  return BASE58.test(value) && value.length >= 32 && value.length <= 44 ? value : null;
}

// Solana RPC endpoint and treasury wallet, from this deployment's Convex env
// vars (point them at devnet on a test deployment).
export function networkConfig() {
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim();
  const treasury = normalizeAddress(process.env.BILLING_SOLANA_TREASURY ?? "");
  if (!rpcUrl || !treasury) {
    throw new Error("SOLANA_RPC_URL and BILLING_SOLANA_TREASURY must be set on Convex.");
  }
  return { rpcUrl, treasury };
}
