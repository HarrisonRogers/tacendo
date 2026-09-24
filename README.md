# Private AI

React + TypeScript with TanStack Start, Vite, and Nitro targeting Node.js. Chat uses the Vercel AI SDK with Phala’s OpenAI-compatible inference endpoint.

## Development

Use Node.js 22.14 or newer and pnpm. Copy `.env.example` to `.env`, then set `PHALA_API_KEY` to a Phala **inference** API key. `PHALA_MODEL` selects a model from Phala’s confidential model catalog and defaults to `openai/gpt-oss-20b`. These are server-only variables; never prefix the key with `VITE_`.

Run `pnpm dev`, open http://localhost:3000, and choose **Start a chat**, or visit `/workspace` directly. Restart the development server after changing environment variables. Vite generates `src/routeTree.gen.ts`; do not edit it manually.

## Chat behavior

- The workspace uses `useChat` for streaming replies, stop, retry, and a new conversation.
- Messages live only in React memory. Refreshing, leaving the workspace, or choosing **New chat** clears them. The app does not write chats to a database, browser storage, or URLs.
- Each request sends the current conversation to `/api/chat`, which forwards it to Phala. The API key and configured model stay on the server.
- This first version supports text only and displays replies as plain text. Attachments, tools, and model/effort selection are not connected.
- Requests ask Phala for `aci_verified` routing. Client-side attestation verification and end-to-end message encryption are not implemented; the app server can read message content.
- The app does not intentionally log prompts or replies, and chat responses use `Cache-Control: no-store`. This does not set Phala’s retention policy or the hosting provider’s logging policy.
- There is no authentication or per-user rate limiting yet. The endpoint uses the configured server API key and is intended for local development until access controls are added.

## Manual verification

1. Start the app with an inference API key and a supported model.
2. Send a message and confirm the reply streams. Ask a follow-up that refers to the first message.
3. Stop a response, then send another message. Try **New chat** after generation stops.
4. Refresh and confirm the conversation is empty.
5. Remove the API key and restart to check the configuration error. Restore it and retry.

Available scripts: `dev`, `typecheck`, `test`, `build`, and `start`. Start the development server once to generate route types before type-checking. Builds and tests are left to the project owner.

A production build emits `.output`; `pnpm start` runs `.output/server/index.mjs`. Set the same environment variables in the deployment environment.
