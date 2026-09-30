import { v } from "convex/values";
import { query } from "../../_generated/server";
import {
  acceptedNetworks,
  billingMode,
  chainFamily,
  networkConfig,
  networkTokens,
  TOKEN_DECIMALS,
} from "../lib/networks";
import { billingAsset, billingNetwork } from "../schemas/billingSchema";

// Where and how to pay on this deployment, so the client never hardcodes
// networks, tokens or treasury addresses. Networks missing an RPC URL or
// treasury are left out. Public data only.
export const get = query({
  args: {},
  returns: v.object({
    mode: v.union(v.literal("mainnet"), v.literal("testnet")),
    networks: v.array(
      v.object({
        network: billingNetwork,
        family: v.union(v.literal("solana"), v.literal("evm")),
        // EVM chain ID for the wallet (e.g. 11155111 for Sepolia).
        evmChainId: v.union(v.number(), v.null()),
        treasury: v.string(),
        tokens: v.array(
          v.object({ asset: billingAsset, address: v.string(), decimals: v.number() }),
        ),
      }),
    ),
  }),
  handler: async () => {
    const networks = acceptedNetworks().flatMap((network) => {
      let treasury: string;
      try {
        treasury = networkConfig(network).treasury;
      } catch {
        return [];
      }
      const family = chainFamily(network);
      return [
        {
          network,
          family,
          evmChainId: family === "evm" ? Number(network.split(":")[1]) : null,
          treasury,
          tokens: networkTokens(network).map((token) => ({
            ...token,
            decimals: TOKEN_DECIMALS,
          })),
        },
      ];
    });
    return { mode: billingMode(), networks };
  },
});
