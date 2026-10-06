import { createFileRoute } from '@tanstack/react-router'

// Native counterpart to getPhalaModels. Reuses the same server-side catalog,
// filtering, pricing checks and application default; no Phala secret is sent.
export const Route = createFileRoute('/api/mobile-models')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verifyPrivySession } = await import('../../server/auth.server')
        const session = await verifyPrivySession(request)
        if (!session.ok) return new Response(session.message, { status: session.status, headers: { 'Cache-Control': 'no-store' } })
        const { readPhalaModels, defaultPhalaModel } = await import('../../server/models.server')
        try {
          const models = await readPhalaModels()
          return Response.json({ models, defaultModel: defaultPhalaModel(models), error: models.length ? null : 'No models are available.' }, { headers: { 'Cache-Control': 'no-store' } })
        } catch {
          return Response.json({ models: [], defaultModel: '', error: 'Unable to load models. Please retry.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
        }
      },
    },
  },
})
