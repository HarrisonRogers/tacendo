import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Keep route changes snapping into place despite smooth scrolling on <html>.
    scrollRestorationBehavior: 'instant',
    defaultPreload: false,
    defaultStaleTime: 0,
    defaultGcTime: 0,
    defaultPendingMs: 150,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
  interface StaticDataRouteOption {
    // Shown in the workspace layout (routes/_workspace.tsx) in place of the
    // chat, keeping the sidebar and any running replies.
    workspacePanel?: boolean
  }
}
