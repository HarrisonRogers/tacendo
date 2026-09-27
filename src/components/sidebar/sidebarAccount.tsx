import { useEffect, useState } from 'react'
import { DropdownMenu } from 'radix-ui'
import { CheckIcon, CopyIcon, EllipsisIcon, LockIcon, LogOutIcon } from 'lucide-react'
import WalletAvatar, { shortAddress } from './walletAvatar'

export type WorkspaceAccount = {
  address: string
  onSignOut: () => Promise<void>
  // Locks encrypted history, clearing decrypted chats from memory.
  onLock?: () => void
}

const menuItemClass = 'flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-zinc-300 outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-white/[0.06] data-[highlighted]:text-white [&>svg]:size-4 [&>svg]:text-zinc-400'

// The menu content isn't portalled: on mobile the sidebar is a modal Radix
// sheet, which blocks pointer events on popups rendered outside it.
export default function SidebarAccount({ account }: { account?: WorkspaceAccount }) {
  const [copied, setCopied] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  if (!account) {
    return (
      <div className="flex items-center gap-3 p-2" aria-hidden>
        <span className="size-8 shrink-0 animate-pulse rounded-full bg-white/[0.06]" />
        <span className="h-3 w-24 animate-pulse rounded bg-white/[0.06]" />
      </div>
    )
  }

  const { address, onSignOut, onLock } = account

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
        <p className="truncate font-mono text-sm text-zinc-200" title={address}>{shortAddress(address)}</p>
        <p className="text-xs text-zinc-500">Solana wallet</p>
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          aria-label="Account actions"
          className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-400 outline-none hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 data-[state=open]:bg-white/[0.06] data-[state=open]:text-white [&>svg]:size-4"
        >
          <EllipsisIcon />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          side="top"
          align="end"
          sideOffset={8}
          className="z-50 min-w-44 rounded-xl border border-white/10 bg-[#1c1920] p-1 shadow-lg shadow-black/40"
        >
          <DropdownMenu.Item
            className={menuItemClass}
            onSelect={event => {
              // Stay open so the confirmation is visible.
              event.preventDefault()
              void navigator.clipboard.writeText(address).then(() => setCopied(true)).catch(() => {})
            }}
          >
            {copied ? <CheckIcon className="text-emerald-300!" /> : <CopyIcon />}
            {copied ? 'Copied' : 'Copy address'}
          </DropdownMenu.Item>
          {onLock && (
            <DropdownMenu.Item className={menuItemClass} onSelect={onLock}>
              <LockIcon />
              Lock chats
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-white/10" />
          <DropdownMenu.Item className={menuItemClass} disabled={signingOut} onSelect={() => { void signOut() }}>
            <LogOutIcon />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <span role="status" className="sr-only">{copied ? 'Address copied' : ''}</span>
    </div>
  )
}
