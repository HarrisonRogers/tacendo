# Private AI

React + TypeScript with TanStack Start, Vite, and Nitro targeting Node.js. Chat uses the Vercel AI SDK with Phala’s OpenAI-compatible inference endpoint.

## Development

Use Node.js 22.14 or newer and pnpm. Copy `.env.example` to `.env`, then set `PHALA_API_KEY` to a Phala **inference** API key. `PHALA_MODEL` sets the initially selected model; without it the app prefers `meta/muse-glimmer-30b`, falling back to the first available model if the preferred model is absent. Chat defaults to Low reasoning effort for models that advertise adjustable effort; change it in the composer. These are server-only variables; never prefix the key with `VITE_`.

Run `pnpm dev`, open http://localhost:3000, and choose **Start a chat**, or visit `/chat` directly. Restart the development server after changing environment variables. Vite generates `src/routeTree.gen.ts`; do not edit it manually.

## Chat behavior

- The workspace uses `useChat` for streaming replies, stop, retry, and a new conversation.
- Replies stream directly through the AI SDK. Requests allow 8,192 output tokens including reasoning, with SDK timeouts of two minutes total, 45 seconds for initial content, and 30 seconds between content chunks.
- Chat history is encrypted in the browser before it is saved to Convex (`src/lib/vaultCrypto.ts`, `src/hooks/useEncryptedHistory.ts`). A random master key wraps a per-chat AES-256-GCM key; messages and titles use fresh IVs and additional data binding the account, chat, message ID, and position. The master key is wrapped under a key derived (HKDF) from each registered passkey's WebAuthn PRF output (`src/lib/vaultPasskey.ts`) and, separately, by a recovery key shown once at setup. Passkeys are only a key source; Privy still handles sign-in, and no assertion or PRF output is sent to the server. A device without a synced passkey unlocks with the recovery key and can add its own passkey (up to 10). Convex stores only ciphertext plus ownership, IDs, ordering, timestamps, and sizes. Keys and plaintext stay in memory; locking, signing out, or switching accounts discards them. Nothing is written to browser storage or URLs.
- Each user message is saved before it is sent for inference; if the save fails, the request is not sent. Replies are saved when they finish (stopped partial replies included, failed replies excluded); a failed reply save is retried with the next message in that chat. Saving at a position removes any later messages, so regenerated replies replace old ones, and with two devices writing one chat the last save wins from its position. An open conversation does not live-update from another device; reopen it to see changes. The sidebar list updates live.
- Encrypted storage does not cover inference: `/api/chat` and Phala still receive plaintext prompts and replies.
- Each request sends the current conversation and selected model ID to `/api/chat`, which validates the selection against Phala’s catalog and forwards it to Phala. The API key stays on the server.
- The composer lists confidential text models from [Phala’s live model catalog](https://docs.phala.com/phala-cloud/confidential-ai/confidential-model/api-reference/models), queried server-side at `GET https://inference.phala.com/v1/models?tee=true`. The catalog is cached for 60 seconds. All available confidential text models are offered, without a release-year restriction. The selector has **Cheapest** and **By company** views and displays USD prices per million input and output tokens from Phala’s catalog. Cheapest sorts by input price, then output price to break ties; missing prices sort last. Company groups combine aliases such as `meta` and `meta-llama`. The UI omits the count and refresh control; loading failures show a retry action. Model selection stays in memory across new chats and applies to sends and retries.
- The effort slider offers Low, Medium, and High when the selected model advertises `reasoning_effort` in its catalog `supported_parameters`. The selection applies to sends and retries and stays in memory across new chats. The server validates the value and model capability, forwarding it as `reasoning_effort`; for other models it omits the parameter. The catalog does not enumerate per-model effort values, so Extra and Max are not offered.
- This first version supports text only and displays replies as plain text. Attachments and tools are not connected.
- Requests ask Phala for `aci_verified` routing. Client-side attestation verification and end-to-end message encryption are not implemented; the app server can read message content.
- The app does not intentionally log prompts or replies, and chat responses use `Cache-Control: no-store`. This does not set Phala’s retention policy or the hosting provider’s logging policy.
- There is no authentication or per-user rate limiting yet. The endpoint uses the configured server API key and is intended for local development until access controls are added.

## Manual verification

1. Start the app with an inference API key and a supported model.
2. Send a message and confirm the reply streams. Ask a follow-up that refers to the first message.
3. Stop a response, then send another message. Try **New chat** after generation stops.
4. Refresh, unlock with the passkey, and reopen the conversation from the sidebar. Sign in on another device that shares the passkey and confirm the same history unlocks there. On a device without it, unlock with the recovery key, add a passkey, and confirm the next unlock uses it. Check that stored Convex records contain only bytes for titles and messages, a wrong recovery key or unrelated passkey fails, and a browser without PRF support shows a clear error.
5. Remove the API key and restart to check the configuration error. Restore it and retry.
6. Confirm the model menu loads, selects `PHALA_MODEL` when available, and scrolls on small screens. Switch models and check that chat requests send the chosen model ID, including retries. Start a new chat and confirm the selection stays the same.
7. Check the catalog loading/error state with Phala unavailable, then restore access and choose **Retry**. Sending should stay disabled until a model is available, without clearing a typed draft.
8. Confirm that all available text models appear. Switch between **Cheapest** and **By company**: check ascending input prices, company headings, visible input/output prices, and that switching views preserves the selected model. Use the arrow keys and Enter to select a model. There should be no model count or refresh control.
9. Select a model with adjustable effort, choose High with the slider or arrow keys, and confirm sends and retries include `effort: "high"`. Switch to a model without effort support and confirm the control disappears and requests omit effort. Switch back or start a new chat and confirm the previous effort remains selected.

Available scripts: `dev`, `typecheck`, `test`, `build`, and `start`. Start the development server once to generate route types before type-checking. Builds and tests are left to the project owner.

A production build emits `.output`; `pnpm start` runs `.output/server/index.mjs`. Set the same environment variables in the deployment environment.
