import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { createServerEntry } from '@tanstack/react-start/server-entry'

const handle = createStartHandler(defaultStreamHandler)

export default createServerEntry({
  async fetch(request) {
    const response = await handle(request)
    // Preserve the streaming body. Never buffer it with text() or json().
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    headers.set('Referrer-Policy', 'no-referrer')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('X-Frame-Options', 'DENY')
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  },
})
