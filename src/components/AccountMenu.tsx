import { useEffect, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { useQuery } from 'convex/react'
import { usePrivy } from '@privy-io/react-auth'
import { useWallets } from '@privy-io/react-auth/solana'
import { api } from '../../convex/_generated/api'
import WalletAvatar, { shortAddress } from './WalletAvatar'

const itemClass = 'flex cursor-default items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-300 outline-none select-none data-highlighted:bg-white/[0.06] data-highlighted:text-white'

export default function AccountMenu() {
  const user = useQuery(api.users.current)
  const { logout } = usePrivy()
  const { wallets } = useWallets()
  const [copied, setCopied] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  if (!user) return null
  const address = user.walletAddress

  const signOut = async () => {
    setSigningOut(true)
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the Privy logout still applies.
    try {
      await Promise.allSettled(wallets.map(wallet => wallet.disconnect()))
      await logout()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Account"
        className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm text-zinc-300 outline-none hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 data-popup-open:bg-white/5"
      >
        <WalletAvatar address={address} />
        <span className="font-mono text-xs">{shortAddress(address)}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
          <Menu.Popup className="w-64 origin-(--transform-origin) rounded-xl border border-white/10 bg-[#1c1922] p-1.5 text-zinc-100 shadow-xl shadow-black/40 outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="flex items-center gap-3 px-3 pt-2 pb-3">
              <WalletAvatar address={address} size={36} />
              <div className="min-w-0">
                <p className="font-mono text-sm">{shortAddress(address)}</p>
                <p className="text-xs text-zinc-500">Solana wallet</p>
              </div>
            </div>
            <Menu.Separator className="mx-1 my-1 h-px bg-white/10" />
            <Menu.Item
              closeOnClick={false}
              className={itemClass}
              onClick={() => {
                void navigator.clipboard.writeText(address).then(() => setCopied(true)).catch(() => {})
              }}
            >
              {copied ? 'Copied' : 'Copy address'}
            </Menu.Item>
            <Menu.Item
              disabled={signingOut}
              className={`${itemClass} data-disabled:opacity-50`}
              onClick={() => { void signOut() }}
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
