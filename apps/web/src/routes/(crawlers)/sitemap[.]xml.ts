import { createFileRoute } from '@tanstack/react-router'
import { absoluteUrl, indexedPaths } from '../../lib/seo'

export const Route = createFileRoute('/(crawlers)/sitemap.xml')({
  server: {
    handlers: {
      GET: () => {
        const urls = indexedPaths.map(path => `  <url><loc>${absoluteUrl(path)}</loc></url>`)
        const body = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...urls,
          '</urlset>',
          '',
        ].join('\n')
        return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
      },
    },
  },
})
