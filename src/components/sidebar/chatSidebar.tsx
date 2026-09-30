import { Link } from '@tanstack/react-router'
import { LockOpenIcon, SquarePenIcon } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '../animate-ui/components/radix/sidebar'
import {
  Accordion,
  AccordionButton,
  AccordionItem,
  AccordionPanel,
} from '../animate-ui/components/headless/accordion'
import SidebarAccount, { type WorkspaceAccount } from './sidebarAccount'

export type ChatSummary = {
  id: string
  title: string
}

export type ChatSection = {
  id: string
  label: string
  chats: ChatSummary[]
  emptyText: string
  onLoadMore?: () => void
  // Shown after the chats, e.g. to unlock a locked section. Closes the
  // mobile sidebar first, since it may open a dialog.
  action?: { label: string, onClick: () => void }
}

type ChatSidebarProps = {
  sections: ChatSection[]
  activeChatId: string | null
  account?: WorkspaceAccount
  newChatDisabled?: boolean
  chatsDisabled?: boolean
  onNewChat: () => void
  onSelectChat: (id: string) => void
}

export default function ChatSidebar({ sections, activeChatId, account, newChatDisabled, chatsDisabled, onNewChat, onSelectChat }: ChatSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar()
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar className="border-sidebar-border">
      <SidebarHeader className="gap-0 p-0">
        <div className="flex h-15 shrink-0 items-center border-b border-sidebar-border px-4">
          <Link to="/" className="font-heading text-lg font-medium tracking-tight text-foreground">Private AI</Link>
        </div>
        <SidebarMenu className="p-2">
          <SidebarMenuItem>
            <SidebarMenuButton
              disabled={newChatDisabled}
              onClick={() => {
                onNewChat()
                closeOnMobile()
              }}
            >
              <SquarePenIcon />
              <span>New chat</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="pt-0">
          <Accordion>
            {sections.map(section => (
              <AccordionItem key={section.id} defaultOpen>
                <AccordionButton className="rounded-md px-2 py-2 text-xs leading-5 font-medium text-muted-foreground/75 hover:text-foreground/80 hover:no-underline focus-visible:ring-2 focus-visible:ring-ring">
                  {section.label}
                </AccordionButton>
                <AccordionPanel className="pt-1 pb-0">
                  {section.chats.length === 0 && (
                    <p className="px-2 py-2 text-sm text-muted-foreground/75">{section.emptyText}</p>
                  )}
                  {(section.chats.length > 0 || section.action) && (
                    <SidebarMenu>
                      {section.chats.map(chat => (
                        <SidebarMenuItem key={chat.id}>
                          <SidebarMenuButton
                            isActive={chat.id === activeChatId}
                            disabled={chatsDisabled}
                            title={chat.title}
                            onClick={() => {
                              onSelectChat(chat.id)
                              closeOnMobile()
                            }}
                          >
                            <span>{chat.title}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                      {section.onLoadMore && (
                        <SidebarMenuItem>
                          <SidebarMenuButton onClick={section.onLoadMore} className="text-muted-foreground/75">
                            <span>Show more</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      )}
                      {section.action && (
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            onClick={() => {
                              closeOnMobile()
                              section.action?.onClick()
                            }}
                            className="text-muted-foreground"
                          >
                            <LockOpenIcon />
                            <span>{section.action.label}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      )}
                    </SidebarMenu>
                  )}
                </AccordionPanel>
              </AccordionItem>
            ))}
          </Accordion>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarAccount account={account} syncDisabled={chatsDisabled} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
