import { createContext, useContext } from 'react'

// What a workspace page (a route with staticData.workspacePanel, such as
// /decide) needs from the layout around it (routes/_workspace.tsx).
export type WorkspaceAccess = {
  // Null for a visitor without a wallet.
  getAccessToken: () => Promise<string | null>
  // Set for a visitor without a wallet: opens wallet sign-in.
  onConnectWallet?: () => void
  // Set when signed in: opens the credits dialog.
  onTopUp?: () => void
}

const WorkspaceAccessContext = createContext<WorkspaceAccess | null>(null)

export const WorkspaceAccessProvider = WorkspaceAccessContext.Provider

export function useWorkspaceAccess() {
  const access = useContext(WorkspaceAccessContext)
  if (!access) throw new Error('useWorkspaceAccess must be used inside the workspace layout.')
  return access
}
