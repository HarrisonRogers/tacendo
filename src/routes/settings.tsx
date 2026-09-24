import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/settings')({
  ssr: false,
  head: () => ({ meta: [{ title: 'Settings — Private AI' }] }),
  component: () => null,
})
