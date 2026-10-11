import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/receipts/$receiptId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleReceipt } = await import('../../server/chat.server')
        return handleReceipt(request, params.receiptId)
      },
    },
  },
})
