import type { Infer } from "convex/values";
import type { billingAsset, billingNetwork } from "../schemas/billingSchema";

export type BillingNetwork = Infer<typeof billingNetwork>;
export type BillingAsset = Infer<typeof billingAsset>;

type NetworkSpec = {
  family: "solana" | "evm";
  testnet: boolean;
  // Official token mints/contracts. EVM addresses are lowercase.
  tokens: Partial<Record<BillingAsset, string>>;
  // How often and how long to wait for a submitted transaction to finalize.
  verify: { delayMs: number; maxAttempts: number };
};

// Solana finalizes in ~15s; Ethereum and Sepolia in ~15 minutes, longer
// under low gas. Tether publishes no testnet USDT, so testnets take USDC only.
const NETWORKS: Record<BillingNetwork, NetworkSpec> = {
  "solana:mainnet": {
    family: "solana",
    testnet: false,
    tokens: {
      USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    },
    verify: { delayMs: 10_000, maxAttempts: 30 },
  },
  "eip155:1": {
    family: "evm",
    testnet: false,
    tokens: {
      USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7",
    },
    verify: { delayMs: 60_000, maxAttempts: 120 },
  },
  // Circle's test USDC (faucet.circle.com).
  "solana:devnet": {
    family: "solana",
    testnet: true,
    tokens: { USDC: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" },
    verify: { delayMs: 10_000, maxAttempts: 30 },
  },
  "eip155:11155111": {
    family: "evm",
    testnet: true,
    tokens: { USDC: "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238" },
    verify: { delayMs: 60_000, maxAttempts: 120 },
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

export function chainFamily(network: BillingNetwork) {
  return NETWORKS[network].family;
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
export function normalizeTransactionId(network: BillingNetwork, id: string) {
  const value = id.trim();
  if (chainFamily(network) === "evm") {
    return /^0x[0-9a-fA-F]{64}$/.test(value) ? value.toLowerCase() : null;
  }
  return BASE58.test(value) && value.length >= 64 && value.length <= 88 ? value : null;
}

// Canonical form of a wallet address, or null if malformed.
export function normalizeAddress(network: BillingNetwork, address: string) {
  const value = address.trim();
  if (chainFamily(network) === "evm") {
    return /^0x[0-9a-fA-F]{40}$/.test(value) ? value.toLowerCase() : null;
  }
  return BASE58.test(value) && value.length >= 32 && value.length <= 44 ? value : null;
}

// RPC endpoint and treasury wallet for a network's chain family, from this
// deployment's Convex env vars (point them at testnets on a test deployment).
export function networkConfig(network: BillingNetwork) {
  const [rpcVar, treasuryVar] =
    chainFamily(network) === "evm"
      ? ["ETHEREUM_RPC_URL", "BILLING_ETHEREUM_TREASURY"]
      : ["SOLANA_RPC_URL", "BILLING_SOLANA_TREASURY"];
  const rpcUrl = process.env[rpcVar]?.trim();
  const treasury = normalizeAddress(network, process.env[treasuryVar] ?? "");
  if (!rpcUrl || !treasury) {
    throw new Error(`${rpcVar} and ${treasuryVar} must be set on Convex.`);
  }
  return { rpcUrl, treasury };
}
