import { createFileRoute } from '@tanstack/react-router';

// A saved chat, by its random client-side ID. The workspace is rendered by
// the /chat layout, which loads and decrypts the chat.
export const Route = createFileRoute('/chat/$chatId')({});
