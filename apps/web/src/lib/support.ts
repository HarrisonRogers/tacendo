import { z } from 'zod'

// Shared by the support form and the server function that sends it.
export const supportForm = z.object({
  email: z.string().trim()
    .min(1, 'Add an email address so we can reply.')
    .max(254, 'Use a shorter email address.')
    .pipe(z.email('Enter a valid email address.')),
  subject: z.string().trim()
    .min(1, 'Add a subject.')
    .max(120, 'Keep the subject under 120 characters.'),
  message: z.string().trim()
    .min(10, 'Tell us a little more about what you need.')
    .max(4000, 'Keep the message under 4,000 characters.'),
  // Hidden from people; bots that fill every field fill this too, and the
  // server drops those requests.
  website: z.string().max(200),
})
export type SupportRequest = z.infer<typeof supportForm>
