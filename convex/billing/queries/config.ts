import { v } from "convex/values";
import { query } from "../../_generated/server";
import {
  acceptedNetworks,
  billingMode,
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
        treasury = networkConfig().treasury;
      } catch {
        return [];
      }
      return [
        {
          network,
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
