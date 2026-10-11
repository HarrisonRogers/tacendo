# PostHog error tracking

## What you still need to do

1. In the linked Vercel project (`tacendo`), add these environment variables in **Project Settings → Environment Variables** for every environment that runs a deploy build (at minimum Production; add Preview if preview deploys should also upload maps and report analytics):
   - `POSTHOG_API_KEY` — sensitive
   - `POSTHOG_PROJECT_ID`
   - `POSTHOG_HOST`
   - `VITE_POSTHOG_KEY`
   - `VITE_POSTHOG_HOST`
2. Ensure Vercel's system and Git environment variables are available to the build, especially `VERCEL_GIT_COMMIT_SHA` and the corresponding repository and commit-ref variables, so source-map uploads have a resolvable release identity.
3. Confirm the Vercel Build Command is `pnpm build` from the repository root (equivalently `pnpm --filter @tacendo/web build`), then trigger a fresh deployment.
4. If production is built somewhere other than the linked Vercel project, configure that deployment path with the same five variable names and Git release context; that path is not represented in this repository.
5. Verify that the fresh deployment produces a new symbol set in PostHog Error Tracking.

No repository CI pipeline exists, so there is no CI secret name to add. The personal API key has already been stored locally under `POSTHOG_API_KEY`; do not copy its value into source code or this report.

## What is now covered

Uncaught browser errors and unhandled promise rejections are captured by the existing PostHog exception autocapture configuration in `apps/web/src/lib/analytics.ts`. Errors caught by the TanStack root route are also sent through the centralized `captureError` helper in `apps/web/src/routes/__root.tsx`, which calls `posthog.captureException`. Console errors are intentionally not captured. No duplicate global error handlers were added.

The app already had and continues to use the browser `posthog-js` initializer; this work did not add a second SDK or server-side error handler.

## Source-map upload

Source-map upload is wired into the Vite production build through the PostHog Rollup plugin. Changed files:

- `apps/web/vite.config.ts`
- `apps/web/package.json`
- `pnpm-lock.yaml`
- `pnpm-workspace.yaml`
- `apps/web/.env.local`
- `apps/web/.env.example`

The exact production build command is `pnpm build` from the repository root (equivalently `pnpm --filter @tacendo/web build`). Every production build using the configured credentials uploads its source maps, injects the matching chunk IDs, and removes the maps after successful upload so they are not publicly deployed. The production build was not run during setup; the first credentialed Vercel deployment still needs to exercise the upload.

## Verify in PostHog

Trigger any application error, then inspect the first captured exception at:

https://us.posthog.com/project/617381/error_tracking

Uploaded symbol sets appear at:

https://us.posthog.com/project/617381/error_tracking/configuration
