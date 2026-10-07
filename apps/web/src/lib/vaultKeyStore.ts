// Keeps synced history unlocked across reloads on this device, until the user
// locks it or signs out.
//
// The master key is stored in IndexedDB as a non-extractable CryptoKey, so
// this site can use it but can't read its bytes out. Like the device history
// key (src/lib/deviceHistoryStore.ts), the browser keeps it in the same
// profile as the site's other data, so anyone with access to this browser
// profile can open synced chats until they're locked.

const DB_NAME = 'private-ai-vault'
const DB_VERSION = 1
const STORE = 'masterKeys'

type RememberedKey = {
  userId: string
  key: CryptoKey
  // The vault's recovery-wrapped key, which is written once at setup. A
  // remembered key is only used with the vault it came from.
  vaultTag: ArrayBuffer
}

function request<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function committed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted.'))
  })
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb() {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'userId' })
    }
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
  })
  dbPromise.catch(() => { dbPromise = null })
  return dbPromise
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer) {
  if (a.byteLength !== b.byteLength) return false
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  return x.every((byte, i) => byte === y[i])
}

export async function rememberVaultKey(userId: string, key: CryptoKey, vaultTag: ArrayBuffer) {
  if (key.extractable) throw new Error('Only a non-extractable key can be remembered.')
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put({ userId, key, vaultTag } satisfies RememberedKey)
  await committed(tx)
}

// The key remembered for this account and vault, if any. A key left from a
// different vault is forgotten.
export async function rememberedVaultKey(userId: string, vaultTag: ArrayBuffer) {
  const db = await openDb()
  const record = await request(db.transaction(STORE).objectStore(STORE).get(userId)) as RememberedKey | undefined
  if (!record) return null
  if (record.key instanceof CryptoKey && !record.key.extractable && sameBytes(record.vaultTag, vaultTag)) {
    return record.key
  }
  await forgetVaultKey(userId)
  return null
}

export async function forgetVaultKey(userId: string) {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(userId)
  await committed(tx)
}
