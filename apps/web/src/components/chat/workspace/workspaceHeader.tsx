import { Link } from '@tanstack/react-router'
import TacendoMark from '../../ui/tacendoMark'
import { SidebarTrigger, useSidebar } from '../../animate-ui/components/radix/sidebar'

export default function WorkspaceHeader() {
  const { isMobile, state } = useSidebar()
  return (
    <header className="flex h-15 shrink-0 items-center gap-3 border-b border-border/50 px-4 sm:px-6">
      <SidebarTrigger className="text-muted-foreground hover:bg-accent hover:text-foreground" />
      {(isMobile || state === 'collapsed') && (
        <Link to="/" className="flex shrink-0 items-center gap-2 font-heading text-lg font-medium tracking-tight">
          <TacendoMark />
          <span>Tacendo</span>
        </Link>
      )}
    </header>
  )
}
