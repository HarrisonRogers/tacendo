import { createFileRoute } from '@tanstack/react-router'
import { workspaceSearchSchema } from '../lib/search'
import { getWorkspaceInfo } from '../functions/site'

export const Route = createFileRoute('/workspace')({
  ssr: 'data-only',
  validateSearch: workspaceSearchSchema,
  loaderDeps: ({ search }) => ({ mode: search.mode }),
  loader: ({ deps }) => getWorkspaceInfo({ data: deps }),
  head: () => ({ meta: [{ title: 'Workspace — Private AI' }] }),
  component: () => null,
})
