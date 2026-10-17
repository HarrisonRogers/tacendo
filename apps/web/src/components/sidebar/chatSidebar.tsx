import { useState } from 'react'
import { Link, useMatchRoute } from '@tanstack/react-router'
import { DropdownMenu } from 'radix-ui'
import { CircleAlertIcon, CircleCheckIcon, ChevronDownIcon, CloudDownloadIcon, CloudOffIcon, CloudUploadIcon, EllipsisIcon, LockOpenIcon, SplitIcon, SquarePenIcon, Trash2Icon, WalletIcon } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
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
import SidebarAccount, { menuItemClass, type WorkspaceAccount } from './sidebarAccount'
import DeleteChatDialog from './deleteChatDialog'
import TacendoMark from '../ui/tacendoMark'

export type ChatSummary = {
  id: string
  title: string
}

// Where a saved chat is kept.
export type ChatLocation = 'synced' | 'device'

const moveItems = {
  synced: { icon: CloudUploadIcon, label: 'Sync chat', pending: 'Syncing…' },
  device: { icon: CloudOffIcon, label: 'Unsync chat', pending: 'Unsyncing…' },
}

export type ChatSection = {
  id: string
  label: string
  chats: ChatSummary[]
  emptyText: string
  onLoadMore?: () => void
  // Whether new chats land in this section, which shows a new chat shortcut
  // when its header is hovered.
  receivesNewChats?: boolean
  // Where its chats can be moved to, if anywhere.
  moveTo?: ChatLocation
  // Shown after the chats, e.g. to unlock a locked section. Closes the
  // mobile sidebar first, since it may open a dialog.
  action?: { label: string, onClick: () => void }
}

type ChatSidebarProps = {
  sections: ChatSection[]
  activeChatId: string | null
  account?: WorkspaceAccount
  // Shown in place of the account for a visitor without a wallet.
  onConnectWallet?: () => void
  newChatDisabled?: boolean
  // Chats with a reply streaming, shown or in the background.
  runningChatIds?: ReadonlySet<string>
  // Replies that finished while their chat wasn't open, until it's opened.
  replyOutcomes?: ReadonlyMap<string, 'done' | 'error'>
  onNewChat: () => void
  onSelectChat: (id: string) => void
  onDeleteChat?: (id: string) => void
  // Moves a chat to its section's `moveTo`.
  onMoveChat?: (id: string, to: ChatLocation) => void
  // Chats being moved, by where they're going.
  movingChatIds?: ReadonlyMap<string, ChatLocation>
}

// Chats shown per section before "Show more".
const PAGE_SIZE = 10

export default function ChatSidebar({ sections, activeChatId, account, onConnectWallet, newChatDisabled, runningChatIds, replyOutcomes, onNewChat, onSelectChat, onDeleteChat, onMoveChat, movingChatIds }: ChatSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar()
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false)
  }
  const startNewChat = () => {
    onNewChat()
    closeOnMobile()
  }
  const [limits, setLimits] = useState<Record<string, number>>({})
  const [chatToDelete, setChatToDelete] = useState<ChatSummary | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  // Where chat menus render: inside the sidebar, since the mobile sidebar
  // sheet blocks popups outside it, but outside the section panels, which
  // clip their content while they animate.
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(null)
  const matchRoute = useMatchRoute()

  return (
    <>
      <Sidebar className="border-sidebar-border">
        <SidebarHeader className="gap-0 p-0">
          <div className="flex h-15 shrink-0 items-center border-b border-sidebar-border px-4">
            <Link to="/" className="flex items-center gap-2 font-heading text-lg font-medium tracking-tight text-foreground">
              <TacendoMark />
              <span>Tacendo</span>
            </Link>
          </div>
          <SidebarMenu className="p-2">
            <SidebarMenuItem>
              <SidebarMenuButton
                disabled={newChatDisabled}
                onClick={startNewChat}
              >
                <SquarePenIcon />
                <span>New chat</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={Boolean(matchRoute({ to: '/decide' }))}>
                <Link to="/decide">
                  <SplitIcon />
                  <span>Decide</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup className="pt-0">
            <Accordion>
              {sections.map(section => {
                const limit = limits[section.id] ?? PAGE_SIZE
                const chats = section.chats.slice(0, limit)
                const hasMore = section.chats.length > limit || Boolean(section.onLoadMore)
                const moveTo = onMoveChat ? section.moveTo : undefined
                const moveItem = moveTo && moveItems[moveTo]
                const showMore = () => {
                  const next = limit + PAGE_SIZE
                  setLimits(current => ({ ...current, [section.id]: next }))
                  // Fetch the next page once the loaded chats run out.
                  if (section.chats.length < next) section.onLoadMore?.()
                }
                return (
                  <AccordionItem key={section.id} defaultOpen>
                    <div className="group/section relative">
                      <AccordionButton
                        showArrow={false}
                        className="items-center justify-start gap-1 rounded-md px-2 py-2 text-xs leading-5 font-medium text-muted-foreground/75 hover:text-foreground/80 hover:no-underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {section.label}
                        <ChevronDownIcon className="pointer-events-none size-3.5 shrink-0 opacity-0 transition-[opacity,transform] duration-200 group-hover/section:opacity-100 group-has-[:focus-visible]/section:opacity-100 [@media(hover:none)]:opacity-100" />
                      </AccordionButton>
                      {section.receivesNewChats && (
                        <button
                          type="button"
                          aria-label="New chat"
                          title="New chat"
                          disabled={newChatDisabled}
                          onClick={startNewChat}
                          className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground/75 outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-muted-foreground/40"
                        >
                          <SquarePenIcon className="size-3.5" />
                        </button>
                      )}
                    </div>
                    <AccordionPanel className="pt-1 pb-0">
                      {section.chats.length === 0 && (
                        <p className="px-2 py-2 text-sm text-muted-foreground/75">{section.emptyText}</p>
                      )}
                      {(section.chats.length > 0 || section.action) && (
                        <SidebarMenu>
                          {chats.map(chat => (
                            <SidebarMenuItem key={chat.id}>
                              <SidebarMenuButton
                                isActive={chat.id === activeChatId}
                                title={chat.title}
                                onClick={() => {
                                  onSelectChat(chat.id)
                                  closeOnMobile()
                                }}
                              >
                                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                                {runningChatIds?.has(chat.id) ? (
                                  <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-brand">
                                    <span className="sr-only">Replying</span>
                                  </span>
                                ) : movingChatIds?.has(chat.id) ? (
                                  <span className="flex shrink-0 animate-pulse text-muted-foreground">
                                    {movingChatIds.get(chat.id) === 'synced'
                                      ? <CloudUploadIcon className="size-3.5" aria-hidden />
                                      : <CloudDownloadIcon className="size-3.5" aria-hidden />}
                                    <span className="sr-only">{movingChatIds.get(chat.id) === 'synced' ? 'Syncing' : 'Unsyncing'}</span>
                                  </span>
                                ) : replyOutcomes?.get(chat.id) === 'done' ? (
                                  <span className="flex shrink-0 text-brand">
                                    <CircleCheckIcon className="size-3.5" aria-hidden />
                                    <span className="sr-only">Reply ready</span>
                                  </span>
                                ) : replyOutcomes?.get(chat.id) === 'error' ? (
                                  <span className="flex shrink-0 text-red-600 dark:text-red-400">
                                    <CircleAlertIcon className="size-3.5" aria-hidden />
                                    <span className="sr-only">Reply failed</span>
                                  </span>
                                ) : null}
                              </SidebarMenuButton>
                              {(onDeleteChat || moveItem) && (
                                <DropdownMenu.Root>
                                  <SidebarMenuAction
                                    asChild
                                    showOnHover
                                    className="text-muted-foreground/75 hover:text-foreground data-[state=open]:bg-sidebar-accent data-[state=open]:text-foreground"
                                  >
                                    <DropdownMenu.Trigger aria-label={`Actions for ${chat.title}`} title="Chat actions">
                                      <EllipsisIcon />
                                    </DropdownMenu.Trigger>
                                  </SidebarMenuAction>
                                  <DropdownMenu.Portal container={menuContainer}>
                                    <DropdownMenu.Content
                                      side="bottom"
                                      align="end"
                                      sideOffset={4}
                                      className="z-50 min-w-40 rounded-xl border border-border bg-popover p-1 shadow-lg shadow-black/10 dark:shadow-black/40"
                                    >
                                      {moveTo && moveItem && (
                                        <DropdownMenu.Item
                                          className={menuItemClass}
                                          disabled={movingChatIds?.has(chat.id)}
                                          onSelect={() => onMoveChat?.(chat.id, moveTo)}
                                        >
                                          <moveItem.icon />
                                          {movingChatIds?.has(chat.id) ? moveItem.pending : moveItem.label}
                                        </DropdownMenu.Item>
                                      )}
                                      {onDeleteChat && (
                                        <DropdownMenu.Item
                                          className={menuItemClass}
                                          onSelect={() => {
                                            // Close the mobile sidebar so the dialog isn't behind it.
                                            closeOnMobile()
                                            setChatToDelete(chat)
                                            setDeleteOpen(true)
                                          }}
                                        >
                                          <Trash2Icon />
                                          Delete
                                        </DropdownMenu.Item>
                                      )}
                                    </DropdownMenu.Content>
                                  </DropdownMenu.Portal>
                                </DropdownMenu.Root>
                              )}
                            </SidebarMenuItem>
                          ))}
                          {hasMore && (
                            <SidebarMenuItem>
                              <SidebarMenuButton onClick={showMore} className="text-muted-foreground/75">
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
                )
              })}
            </Accordion>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border">
          {onConnectWallet ? (
            <div className="p-2">
              <button
                type="button"
                onClick={() => {
                  closeOnMobile()
                  onConnectWallet()
                }}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-brand px-4 text-sm font-medium text-brand-foreground transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px [&>svg]:size-4"
              >
                <WalletIcon />
                Connect wallet
              </button>
            </div>
          ) : (
            // Locking or unlocking reloads the workspace, which stops every reply.
            <SidebarAccount account={account} replyRunning={Boolean(runningChatIds?.size)} />
          )}
        </SidebarFooter>
        <SidebarRail />
        <div ref={setMenuContainer} />
      </Sidebar>
      {/* Outside the sidebar, which unmounts its content when closed on mobile. */}
      {onDeleteChat && (
        <DeleteChatDialog
          chat={chatToDelete}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onConfirm={onDeleteChat}
        />
      )}
    </>
  )
}
