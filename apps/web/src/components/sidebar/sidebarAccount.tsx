import { useEffect, useState } from 'react'
import { DropdownMenu } from 'radix-ui'
import { BugIcon, CheckIcon, CloudIcon, CopyIcon, EllipsisIcon, GaugeIcon, LockIcon, LockOpenIcon, LogOutIcon, SettingsIcon } from 'lucide-react'
import { useSidebar } from '../animate-ui/components/radix/sidebar'
import WalletAvatar, { shortAddress } from './walletAvatar'
import { formatUsd } from '../../lib/billing'

export type WorkspaceAccount = {
  address: string
  onSignOut: () => Promise<void>
  // Synced history, when available: turned on or unlocked from the menu, or
  // locked, clearing decrypted synced chats from memory.
  sync?: { status: 'off' | 'locked' | 'unlocked', onAction: () => void }
  // Opens the settings dialog, when available.
  onOpenSettings?: () => void
  // Opens the bug report dialog, when available.
  onReportBug?: () => void
  // Spendable credit in USD nanos (undefined while loading) and the credits
  // dialog, when billing is available.
  credits?: { available?: bigint, onOpen: () => void }
}

const syncItems = {
  off: { icon: CloudIcon, label: 'Turn on sync' },
  locked: { icon: LockOpenIcon, label: 'Unlock synced chats' },
  unlocked: { icon: LockIcon, label: 'Lock synced chats' },
}

export const menuItemClass = 'flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground/80 outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-foreground [&>svg]:size-4 [&>svg]:text-muted-foreground'

// The menu content isn't portalled: on mobile the sidebar is a modal Radix
// sheet, which blocks pointer events on popups rendered outside it.
// `replyRunning` warns on the sync action while a reply is running, since
// locking or unlocking remounts the workspace and stops the reply. Setup and
// unlock warn again in their dialog before finishing.
export default function SidebarAccount({ account, replyRunning }: { account?: WorkspaceAccount, replyRunning?: boolean }) {
  const [copied, setCopied] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const { isMobile, setOpenMobile } = useSidebar()

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  if (!account) {
    return (
      <div className="flex items-center gap-3 p-2" aria-hidden>
        <span className="size-8 shrink-0 animate-pulse rounded-full bg-accent" />
        <span className="h-3 w-24 animate-pulse rounded bg-accent" />
      </div>
    )
  }

  const { address, onSignOut, sync, onOpenSettings, onReportBug, credits } = account
  const syncItem = sync && syncItems[sync.status]

  const signOut = async () => {
    setSigningOut(true)
    try {
      await onSignOut()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="flex items-center gap-2 p-2">
      <WalletAvatar address={address} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-sm text-foreground/90" title={address}>{shortAddress(address)}</p>
        <p className="text-xs text-muted-foreground/75 tabular-nums">
          {credits?.available !== undefined ? `${formatUsd(credits.available < 0n ? 0n : credits.available)} credit` : 'Solana wallet'}
        </p>
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          aria-label="Account actions"
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground [&>svg]:size-4"
        >
          <EllipsisIcon />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          side="top"
          align="end"
          sideOffset={8}
          className="z-50 min-w-44 rounded-xl border border-border bg-popover p-1 shadow-lg shadow-black/10 dark:shadow-black/40"
        >
          {credits && (
            <DropdownMenu.Item
              className={menuItemClass}
              onSelect={() => {
                // The mobile sidebar sheet would block the dialog.
                if (isMobile) setOpenMobile(false)
                credits.onOpen()
              }}
            >
              <GaugeIcon />
              Credits & usage
              {credits.available !== undefined && (
                <span className="ml-auto pl-4 text-xs text-muted-foreground tabular-nums">
                  {formatUsd(credits.available < 0n ? 0n : credits.available)}
                </span>
              )}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            className={menuItemClass}
            onSelect={event => {
              // Stay open so the confirmation is visible.
              event.preventDefault()
              void navigator.clipboard.writeText(address).then(() => setCopied(true)).catch(() => {})
            }}
          >
            {copied ? <CheckIcon className="text-emerald-600! dark:text-emerald-300!" /> : <CopyIcon />}
            {copied ? 'Copied' : 'Copy address'}
          </DropdownMenu.Item>
          {sync && syncItem && (
            <DropdownMenu.Item
              className={menuItemClass}
              onSelect={() => {
                // Sync setup and unlock open a dialog, which the mobile sidebar
                // sheet would block.
                if (isMobile && sync.status !== 'unlocked') setOpenMobile(false)
                sync.onAction()
              }}
            >
              <syncItem.icon />
              <span className="flex flex-col">
                {syncItem.label}
                {replyRunning && (
                  <span className="text-xs text-amber-700 dark:text-amber-200">Stops the reply in progress</span>
                )}
              </span>
            </DropdownMenu.Item>
          )}
          {onOpenSettings && (
            <DropdownMenu.Item
              className={menuItemClass}
              onSelect={() => {
                // The mobile sidebar sheet would block the dialog.
                if (isMobile) setOpenMobile(false)
                onOpenSettings()
              }}
            >
              <SettingsIcon />
              Settings
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-foreground/10" />
          <DropdownMenu.Item className={menuItemClass} disabled={signingOut} onSelect={() => { void signOut() }}>
            <LogOutIcon />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      {onReportBug && (
        <button
          type="button"
          aria-label="Report a bug"
          title="Report a bug"
          onClick={() => {
            // The mobile sidebar sheet would block the dialog.
            if (isMobile) setOpenMobile(false)
            onReportBug()
          }}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-5"
        >
          <BugIcon />
        </button>
      )}
      <span role="status" className="sr-only">{copied ? 'Address copied' : ''}</span>
    </div>
  )
}
