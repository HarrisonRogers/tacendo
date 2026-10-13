import { createFileRoute } from '@tanstack/react-router'
import { legalContactEmail } from '../../lib/legal'
import { absoluteUrl } from '../../lib/seo'

// Tells security researchers how to report a vulnerability (RFC 9116).
// Expires is required and must be under a year away, so it rolls forward
// rather than going stale.
const EXPIRES_IN_DAYS = 180

export const Route = createFileRoute('/(crawlers)/.well-known/security.txt')({
  server: {
    handlers: {
      GET: () => {
        const expires = new Date(Date.now() + EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000)
        expires.setUTCHours(0, 0, 0, 0)
        const body = [
          `Contact: mailto:${legalContactEmail}`,
          `Expires: ${expires.toISOString()}`,
          'Preferred-Languages: en',
          `Canonical: ${absoluteUrl('/.well-known/security.txt')}`,
          '',
        ].join('\n')
        return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
      },
    },
  },
})
