import type { AuthConfig } from "convex/server";

// Access tokens are issued by Convex Auth on this deployment (convex/auth.ts)
// and verified against the JWKS it serves at CONVEX_SITE_URL (see http.ts).
export default {
  providers: [
    {
      // Always set by Convex on every deployment.
      domain: process.env.CONVEX_SITE_URL!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
