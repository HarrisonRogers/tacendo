import { z } from 'zod'

// Only presentation preferences belong in URLs. Never add message content here.
export const workspaceSearchSchema = z.object({
  mode: z.enum(['write', 'explore', 'code']).catch('write'),
})

export type WorkspaceMode = z.infer<typeof workspaceSearchSchema>['mode']
