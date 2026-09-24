# Private AI — TanStack Start foundation

React + TypeScript with TanStack Start, file-based TanStack Router routes, Vite, and Nitro targeting Node.js. The home page has a simple text placeholder; workspace and settings remain blank.

## Development

Use Node.js 22.14 or newer and the project's package manager to install dependencies and run the `dev` script. The development server uses http://localhost:3000. No environment variables or external services are required.

Vite generates `src/routeTree.gen.ts` automatically. Do not edit it manually.

## Retained framework setup

- `/`: a text placeholder with full-document SSR, a deferred loader, and an `Await` boundary.
- `/workspace?mode=write`: data-only SSR, Zod-validated search parameters, `loaderDeps`, and a typed server-function loader.
- `/settings`: a client-only route placeholder.
- `src/routes/__root.tsx`: HTML document, metadata, scripts, and minimal error/not-found handling.
- `src/functions/site.ts`: typed server functions and an unused fixed-text streaming example for future UI work.
- `src/server/site.server.ts`: explicit server-only module boundary.
- `src/server.ts`: streaming response handling and response headers.
- `vite.config.ts`: import protection and the Nitro Node runtime adapter.

No wallet authentication, database, encryption implementation, payments, or AI provider is connected. The placeholder uses minimal inline spacing and typography, with no branding components, navigation shell, or device-preference UI.

## Validation and deployment

Available scripts: `dev`, `typecheck`, `test`, `build`, and `start`. Start the development server once to generate route types before type-checking. The agent has not run builds or tests.

A production build emits `.output`; the `start` script runs `.output/server/index.mjs`. Changing hosting adapters does not require changing the TanStack route or server-function model.
