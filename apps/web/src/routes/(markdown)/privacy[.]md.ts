import { createFileRoute } from '@tanstack/react-router'
import { markdownResponse, pageMarkdown } from '../../lib/llms'

// The /privacy page as Markdown, for AI crawlers (see src/lib/llms.ts).
export const Route = createFileRoute('/(markdown)/privacy.md')({
  server: { handlers: { GET: () => markdownResponse(pageMarkdown('/privacy')) } },
})
