import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/decide')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleDecide } = await import('../../server/decide.server')
        return handleDecide(request)
      },
    },
  },
})
