import { createFileRoute } from '@tanstack/react-router'
import { absoluteUrl } from '../../lib/seo'

// Private pages use a noindex tag instead of Disallow, so link previews still
// load them and crawlers can read the tag.
export const Route = createFileRoute('/(crawlers)/robots.txt')({
  server: {
    handlers: {
      GET: () => new Response(
        ['User-agent: *', 'Allow: /', 'Disallow: /api/', '', `Sitemap: ${absoluteUrl('/sitemap.xml')}`, ''].join('\n'),
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
      ),
    },
  },
})
