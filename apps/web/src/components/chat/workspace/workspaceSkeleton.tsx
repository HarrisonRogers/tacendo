import { useState } from 'react'
import PromptBar from '../promptBar'
import WorkspaceHeader from './workspaceHeader'
import EmptyChat from './emptyChat'
import { AiDisclaimer } from './footerNotes'
import { useComposerAppearance } from './composerAppearance'
import { skeletonModelPicker, type ListedCatalog } from './useModelCatalog'
import { hasStoredSession } from '../../auth/convexAuthProvider'
import ChatSidebar, { type ChatSection } from '../../sidebar/chatSidebar'
import { SidebarInset, SidebarProvider } from '../../animate-ui/components/radix/sidebar'

const LOADING_SECTIONS: ChatSection[] = [{ id: 'loading', label: 'Recent', chats: [], emptyText: '' }]
const noop = () => {}

// Covers the workspace, in the same layout, while the session and saved chats
// load, so /chat appears straight away and nothing moves when it's removed.
// The model picker shows the models the page loaded with, as the workspace
// will, so it doesn't wait on the session. A page shown in place of the chat
// (panelOpen) gets an empty area instead of the composer.
export default function WorkspaceSkeleton({ description, chatOpen, panelOpen, catalog }: { description: string, chatOpen?: boolean, panelOpen?: boolean, catalog?: ListedCatalog }) {
  const composerAppearance = useComposerAppearance()
  // Read once: a browser without a session opens as a visitor.
  const [picker] = useState(() => catalog === undefined ? undefined : skeletonModelPicker(catalog, !hasStoredSession()))
  return (
    <SidebarProvider aria-busy className="fixed inset-0 z-30 h-dvh bg-background text-foreground">
      <ChatSidebar
        sections={LOADING_SECTIONS}
        activeChatId={null}
        newChatDisabled
        onNewChat={noop}
        onSelectChat={noop}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-background">
        <WorkspaceHeader />
        {panelOpen ? <div className="flex-1" /> : (
          <>
            {chatOpen ? <div className="flex-1" /> : <EmptyChat description={description} />}
            <footer className="mx-auto w-full max-w-3xl shrink-0 px-5 pt-3 pb-5 sm:px-8">
              <PromptBar {...composerAppearance} {...(picker ?? {})} modelsLoading={!picker} lockedLabel="Connect wallet" sendDisabled />
              {/* Holds the place of the storage note, which depends on the account. */}
              <p className="mt-3 text-center text-xs" aria-hidden>&nbsp;</p>
              <AiDisclaimer />
            </footer>
          </>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}
