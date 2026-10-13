import PromptBar from '../promptBar'
import WorkspaceHeader from './workspaceHeader'
import EmptyChat from './emptyChat'
import { AiDisclaimer } from './footerNotes'
import { useComposerAppearance } from './composerAppearance'
import ChatSidebar, { type ChatSection } from '../../sidebar/chatSidebar'
import { SidebarInset, SidebarProvider } from '../../animate-ui/components/radix/sidebar'

const LOADING_SECTIONS: ChatSection[] = [{ id: 'loading', label: 'Recent', chats: [], emptyText: '' }]
const noop = () => {}

// Covers the workspace, in the same layout, while the session and saved chats
// load, so /chat appears straight away and nothing moves when it's removed.
export default function WorkspaceSkeleton({ description, chatOpen }: { description: string, chatOpen?: boolean }) {
  const composerAppearance = useComposerAppearance()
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
        {chatOpen ? <div className="flex-1" /> : <EmptyChat description={description} />}
        <footer className="mx-auto w-full max-w-3xl shrink-0 px-5 pt-3 pb-5 sm:px-8">
          <PromptBar {...composerAppearance} modelsLoading sendDisabled />
          {/* Holds the place of the storage note, which depends on the account. */}
          <p className="mt-3 text-center text-xs" aria-hidden>&nbsp;</p>
          <AiDisclaimer />
        </footer>
      </SidebarInset>
    </SidebarProvider>
  )
}
