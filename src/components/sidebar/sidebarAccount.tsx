import { useEffect, useState } from 'react'
import { CheckIcon, CopyIcon, LockIcon, LogOutIcon } from 'lucide-react'
import WalletAvatar, { shortAddress } from './walletAvatar'

export type WorkspaceAccount = {
  address: string
  onSignOut: () => Promise<void>
  // Locks encrypted history, clearing decrypted chats from memory.
  onLock?: () => void
}

const iconButtonClass = 'grid size-8 shrink-0 place-items-center rounded-lg text-zinc-400 outline-none hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-50 [&>svg]:size-4'

// Inline actions rather than a dropdown: on mobile the sidebar is a modal
// Radix sheet, which blocks pointer events on popups portalled outside it.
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
      <button
        type="button"
        aria-label="Copy address"
        title={copied ? 'Copied' : 'Copy address'}
        className={iconButtonClass}
        onClick={() => {
          void navigator.clipboard.writeText(address).then(() => setCopied(true)).catch(() => {})
        }}
      >
        {copied ? <CheckIcon className="text-emerald-300" /> : <CopyIcon />}
      </button>
      {onLock && (
        <button type="button" aria-label="Lock chats" title="Lock chats" className={iconButtonClass} onClick={onLock}>
          <LockIcon />
        </button>
      )}
      <button
        type="button"
        aria-label={signingOut ? 'Signing out…' : 'Sign out'}
        title="Sign out"
        disabled={signingOut}
        className={iconButtonClass}
        onClick={() => { void signOut() }}
      >
        <LogOutIcon />
      </button>
      <span role="status" className="sr-only">{copied ? 'Address copied' : ''}</span>
    </div>
  )
}
