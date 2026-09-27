import { Link } from '@tanstack/react-router'
import { SquarePenIcon } from 'lucide-react'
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

type ChatSidebarProps = {
  chats: ChatSummary[]
  activeChatId: string | null
  account?: WorkspaceAccount
  newChatDisabled?: boolean
  chatsDisabled?: boolean
  onNewChat: () => void
  onSelectChat: (id: string) => void
  onLoadMore?: () => void
}

export default function ChatSidebar({ chats, activeChatId, account, newChatDisabled, chatsDisabled, onNewChat, onSelectChat, onLoadMore }: ChatSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar()
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar className="border-sidebar-border">
      <SidebarHeader className="gap-0 p-0">
        <div className="flex h-15 shrink-0 items-center border-b border-sidebar-border px-4">
          <Link to="/" className="font-heading text-lg font-medium tracking-tight text-zinc-100">Private AI</Link>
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
            <AccordionItem defaultOpen>
              <AccordionButton className="rounded-md px-2 py-2 text-xs leading-5 font-medium text-zinc-500 hover:text-zinc-300 hover:no-underline focus-visible:ring-2 focus-visible:ring-white/30">
                Previous chats
              </AccordionButton>
              <AccordionPanel className="pt-1 pb-0">
                {chats.length === 0 ? (
                  <p className="px-2 py-2 text-sm text-zinc-500">No previous chats yet.</p>
                ) : (
                  <SidebarMenu>
                    {chats.map(chat => (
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
                    {onLoadMore && (
                      <SidebarMenuItem>
                        <SidebarMenuButton onClick={onLoadMore} className="text-zinc-500">
                          <span>Show more</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )}
                  </SidebarMenu>
                )}
              </AccordionPanel>
            </AccordionItem>
          </Accordion>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarAccount account={account} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
