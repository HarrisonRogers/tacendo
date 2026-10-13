import { createFileRoute } from '@tanstack/react-router'
import { markdownResponse, pageMarkdown } from '../../lib/llms'

// The /support page as Markdown, for AI crawlers (see src/lib/llms.ts).
export const Route = createFileRoute('/(markdown)/support.md')({
  server: { handlers: { GET: () => markdownResponse(pageMarkdown('/support')) } },
})
