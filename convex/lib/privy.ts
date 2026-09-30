const PRIVY_API_URL = "https://api.privy.io/v1";

export type PrivyProfile =
  | { found: false }
  | { found: true; solanaWallets: string[]; ethereumWallets: string[] };

// External (non-embedded) wallets of one chain linked to a Privy user profile.
function externalWallets(profile: unknown, chainType: "solana" | "ethereum"): string[] {
  if (!profile || typeof profile !== "object") return [];
  const accounts = (profile as { linked_accounts?: unknown }).linked_accounts;
  if (!Array.isArray(accounts)) return [];
  return accounts.flatMap((account: unknown) => {
    if (!account || typeof account !== "object") return [];
    const { type, chain_type, address, wallet_client_type, connector_type } =
      account as Record<string, unknown>;
    const embedded =
      wallet_client_type === "privy" || connector_type === "embedded";
    return type === "wallet" &&
      chain_type === chainType &&
      typeof address === "string" &&
      !embedded
      ? [address]
      : [];
  });
}

// Reads the authoritative Privy profile. Throws on transient failures so
// callers can retry; a missing user is reported as `found: false`.
export async function fetchPrivyProfile(privyUserId: string): Promise<PrivyProfile> {
  const appId = process.env.PRIVY_APP_ID;
  const appSecret = process.env.PRIVY_APP_SECRET;
  if (!appId || !appSecret) {
    throw new Error("PRIVY_APP_ID and PRIVY_APP_SECRET must be set on Convex.");
  }

  const response = await fetch(
    `${PRIVY_API_URL}/users/${encodeURIComponent(privyUserId)}`,
    {
      headers: {
        Authorization: `Basic ${btoa(`${appId}:${appSecret}`)}`,
        "privy-app-id": appId,
      },
    },
  );
  if (response.status === 404) return { found: false };
  if (!response.ok) {
    throw new Error(`Privy user lookup failed (${response.status}).`);
  }
  const profile: unknown = await response.json();
  return {
    found: true,
    solanaWallets: externalWallets(profile, "solana"),
    // Linked for billing only; sign-in stays Solana-only.
    ethereumWallets: externalWallets(profile, "ethereum"),
  };
}

// The single wallet an account may use, or null if it has none or several.
export function eligibleWallet(profile: PrivyProfile) {
  return profile.found && profile.solanaWallets.length === 1
    ? profile.solanaWallets[0]
    : null;
}
