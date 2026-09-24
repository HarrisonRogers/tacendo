# Project guidance

## Project context

- Private AI is a privacy-focused TanStack Start app built with React and TypeScript.
- It uses Phala's OpenAI-compatible API to run open-weight models in trusted execution environments (TEEs) for secure inference.
- Preserve the privacy intent of the project. Keep API keys and other secrets on the server, and avoid logging prompts, replies, or sensitive user data.
- Describe security guarantees accurately. TEE inference does not by itself mean the app provides end-to-end encryption or client-side attestation verification.

## Naming conventions

- Prefer PascalCase (for example, `ModelSelector`) for new project-owned names, including components, types, and component files.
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
- Do not manually edit generated files such as `src/routeTree.gen.ts`.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
