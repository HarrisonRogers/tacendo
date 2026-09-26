import type { AuthConfig } from "convex/server";

// Privy access tokens: ES256, issued by privy.io, audience = Privy app ID.
// Set PRIVY_APP_ID on the Convex deployment before pushing.
const privyAppId = process.env.PRIVY_APP_ID;

export default {
  providers: [
    {
      type: "customJwt",
      applicationID: privyAppId,
      issuer: "privy.io",
      jwks: `https://auth.privy.io/api/v1/apps/${privyAppId}/jwks.json`,
      algorithm: "ES256",
    },
  ],
} satisfies AuthConfig;
