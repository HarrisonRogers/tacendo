# Project guidance

## Project context

- Tacendo is a privacy-focused chat app with a TanStack Start web client (React and TypeScript), a native iOS client (Swift), and a shared Convex backend.
- It uses Phala's OpenAI-compatible API to run open-weight models in trusted execution environments (TEEs) for secure inference.
- Preserve the privacy intent of the project. Keep API keys and other secrets on the server, and avoid logging prompts, replies, or sensitive user data.
- Describe security guarantees accurately. TEE inference does not by itself mean the app provides end-to-end encryption or client-side attestation verification.

## Repository layout

- This is a pnpm workspace. The Convex backend is shared by every client, so it stays at the repo root.

  ```text
  convex/        # Shared Convex backend (run `npx convex ...` from the repo root)
  apps/
    web/         # TanStack Start web app (@tacendo/web)
    ios/         # Native iOS app (Xcode project, Swift)
  ```

- Web code imports Convex through the `@convex/*` alias (for example, `@convex/_generated/api`), not relative paths.
- The iOS app uses the Convex Swift client (`ConvexMobile`) and calls functions by path (for example, `"users/queries/current:get"`). Swift does not use `convex/_generated`, so renaming or moving a Convex function also means updating the iOS call sites.
- Keep the root `package.json` limited to what `convex/` and workspace scripts need. App dependencies belong in the app's own `package.json`.
- Run web-only package commands with a filter (for example, `pnpm --filter @tacendo/web add <pkg>`).

## Naming conventions

- Use PascalCase for component and type names (for example, `ModelSelector`).
- Use camelCase for project-owned file names, including component files (for example, `modelSelector.tsx`, `authProvider.tsx`). The component exported from the file stays PascalCase.
- Respect framework, language, and external API naming requirements, including TanStack route filenames and React's `use` prefix for hooks.
- Avoid unrelated renames when working on existing code.

## Commits

- Use standard Conventional Commit prefixes in lowercase, such as `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`, and `test:`.
- Keep commit messages concise and descriptive.
- Do not commit or push changes unless explicitly instructed by the user.

## Development workflow

- Never run builds. The project owner handles builds and testing.
- Leave tests and other executable verification to the owner unless explicitly requested. Review changes statically and explain any checks the owner should run.
- Do not install, upgrade, or otherwise change dependencies or lockfiles unless requested or explicitly authorized.
- Use pnpm when package-manager commands are authorized.
- Keep changes focused on the requested task and preserve unrelated work.
- Do not manually edit generated files such as `apps/web/src/routeTree.gen.ts`.

## Forms

- Build forms with TanStack Form (`@tanstack/react-form`). Do not manage form fields, submission state, or errors with hand-rolled `useState`.
- Validate forms with Zod schemas, passed to TanStack Form's `validators` (Zod implements Standard Schema, so no adapter is needed).
- Reuse the same Zod schema for the server function's input validator when the form submits to one, so client and server validation stay in sync.

## Component structure

- Group web components in `apps/web/src/components/` by feature. Do not add new components to the root of `apps/web/src/components/`.

  ```text
  apps/web/src/components/
    ui/            # Generic, app-agnostic primitives (Button, Input, Skeleton)
    animate-ui/    # Vendored registry code; do not reorganize
    auth/          # Sign-in gate and auth providers
    chat/          # Workspace, prompt bar, message rendering
    sidebar/       # Chat sidebar and account menu
    effects/       # Decorative visuals (ShapeWaves, ShinyText)
  ```

- Put a component used by only one feature in that feature's folder. When a second feature needs it, move it to `ui/` (or `effects/` if it is decorative).
- Keep files flat inside a feature folder (`chat/promptBar.tsx`). Give a component its own subfolder (`chat/promptBar/promptBar.tsx`) only when it grows private subcomponents or hooks.
- Add a new feature folder when a feature has several components of its own instead of overloading an existing folder.
- When adding a component from a registry (shadcn, Animate UI, React Bits), rename the file to camelCase and update its imports.
- Import components directly from their files. Do not add `index.ts` barrel files.

## Convex structure

- Organize `convex/` by domain (for example, `users`, `chats`). Each domain gets its own folder with the following subfolders, and only the ones it needs:

  ```text
  convex/
    schema.ts              # Composes every domain schema
    http.ts                # Must stay at the root (Convex requirement)
    crons.ts               # Must stay at the root (Convex requirement)
    auth.config.ts         # Must stay at the root (Convex requirement)
    lib/                   # Shared helpers used across domains
    users/
      schemas/
        usersSchema.ts     # Tables and shared validators for this domain
      queries/
        current.ts
      mutations/
        upsert.ts
      actions/
        sync.ts
      lib/                 # Helpers used only by this domain
  ```

- Put `query`/`internalQuery` in `queries/`, `mutation`/`internalMutation` in `mutations/`, and `action`/`internalAction` in `actions/`. Group closely related functions in one file rather than creating one file per function when they share helpers.
- File and folder paths become the function reference (`convex/users/queries/current.ts` → `api.users.queries.current.<export>`), so use camelCase for Convex file and folder names. Update every `api.*`/`internal.*` reference when moving a function.
- Each domain defines its tables in `schemas/` as a function that returns a table map, and `convex/schema.ts` only composes them:

  ```ts
  // convex/users/schemas/usersSchema.ts
  export const userStatus = v.union(v.literal("active"), v.literal("ineligible"));

  export function usersSchema() {
    return {
      users: defineTable({ status: userStatus /* ... */ }).index("by_status", ["status"]),
    };
  }

  // convex/schema.ts
  export default defineSchema({
    ...usersSchema(),
    ...chatsSchema(),
  });
  ```

- Table names must be unique across all domain schemas. Export shared validators from the owning domain's schema file instead of redefining them.
- Schema files must only define tables and validators; never export Convex functions from them.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
