import { createFileRoute } from '@tanstack/react-router';

// A saved chat, by its random client-side ID. The workspace is rendered by
// the workspace layout, which loads and decrypts the chat.
export const Route = createFileRoute('/_workspace/chat/$chatId')({});
