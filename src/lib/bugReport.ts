import { z } from 'zod'

export const bugReportAreas = [
  { value: 'chat', label: 'Chat & replies' },
  { value: 'models', label: 'Models' },
  { value: 'sync', label: 'Sync & history' },
  { value: 'billing', label: 'Credits & billing' },
  { value: 'other', label: 'Something else' },
] as const

// Shared by the bug report form and, once reports are sent, the server
// function that receives them.
export const bugReportForm = z.object({
  area: z.enum(['chat', 'models', 'sync', 'billing', 'other'], 'Choose an area.'),
  summary: z.string().trim()
    .min(1, 'Add a short summary.')
    .max(120, 'Keep the summary under 120 characters.'),
  details: z.string().trim()
    .min(10, 'Describe what happened in a little more detail.')
    .max(4000, 'Keep the details under 4,000 characters.'),
})
export type BugReport = z.infer<typeof bugReportForm>
