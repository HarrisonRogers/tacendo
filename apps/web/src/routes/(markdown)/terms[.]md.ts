import { createFileRoute } from '@tanstack/react-router'
import { markdownResponse, pageMarkdown } from '../../lib/llms'

// The /terms page as Markdown, for AI crawlers (see src/lib/llms.ts).
export const Route = createFileRoute('/(markdown)/terms.md')({
  server: { handlers: { GET: () => markdownResponse(pageMarkdown('/terms')) } },
})
