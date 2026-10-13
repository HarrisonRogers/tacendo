import { createFileRoute } from '@tanstack/react-router'
import { llmsTxt, markdownResponse } from '../../lib/llms'

export const Route = createFileRoute('/(crawlers)/llms.txt')({
  server: { handlers: { GET: () => markdownResponse(llmsTxt()) } },
})
