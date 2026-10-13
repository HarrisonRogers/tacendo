import { createFileRoute } from '@tanstack/react-router'
import { llmsFullTxt, markdownResponse } from '../../lib/llms'

export const Route = createFileRoute('/(crawlers)/llms-full.txt')({
  server: { handlers: { GET: () => markdownResponse(llmsFullTxt()) } },
})
