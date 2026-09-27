import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { SetupVault, UnlockVault } from './vaultForms'

type UnlockedVault = {
  userId: Id<'users'>
  masterKey: CryptoKey
  lock: () => void
}

const VaultContext = createContext<UnlockedVault | null>(null)

export function useVault() {
  const vault = useContext(VaultContext)
  if (!vault) throw new Error('useVault must be used inside an unlocked VaultGate.')
  return vault
}

// Renders children only while the user's history key is unlocked in memory.
// The key is never persisted; locking, signing out or switching accounts
// unmounts the children, discarding decrypted chats with them. Key this
// component by user ID so a different account never inherits an unlocked key.
export default function VaultGate({ userId, children }: { userId: Id<'users'>, children: ReactNode }) {
  const vault = useQuery(api.vaults.queries.current.get)
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null)
  const lock = useCallback(() => setMasterKey(null), [])
  const unlocked = useMemo(() => masterKey ? { userId, masterKey, lock } : null, [userId, masterKey, lock])

  if (unlocked) return <VaultContext.Provider value={unlocked}>{children}</VaultContext.Provider>
  if (vault === undefined) return <main className="h-dvh bg-[#120f17]" aria-busy />
  if (vault === null) return <SetupVault userId={userId} onUnlock={setMasterKey} />
  return <UnlockVault userId={userId} vault={vault} onUnlock={setMasterKey} />
}
