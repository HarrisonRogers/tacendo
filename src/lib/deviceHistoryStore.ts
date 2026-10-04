// Chat history kept only in this browser (IndexedDB), for accounts without
// sync or sessions where synced history is locked. Nothing here is uploaded.
//
// Titles, messages and attachments are encrypted with a per-account AES-GCM
// key generated here and stored non-extractable, so it can be used by this
// site but not read out by it. The browser keeps that key in the same profile as the data, so
// this keeps plaintext out of the stored records but doesn't protect against
// someone with access to the device. Clearing site data deletes the history.

import type { EncryptedBlob } from './vaultCrypto'

export type DeviceChatRecord = {
  userId: string
  chatId: string
  title: EncryptedBlob
  updatedAt: number
}

export type DeviceMessageRecord = {
  userId: string
  chatId: string
  seq: number
  messageId: string
  payload: EncryptedBlob
}

// A file attached to a message, by its position among the message's files.
// Stored apart from the message so saving a chat doesn't rewrite its files.
export type DeviceAttachmentRecord = {
  userId: string
  chatId: string
  messageId: string
  index: number
  payload: EncryptedBlob
}

const DB_NAME = 'private-ai-history'
const DB_VERSION = 2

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
    req.onupgradeneeded = event => {
      const db = req.result
      if (event.oldVersion < 1) {
        db.createObjectStore('keys', { keyPath: 'userId' })
        db.createObjectStore('chats', { keyPath: ['userId', 'chatId'] })
          .createIndex('by_userId_and_updatedAt', ['userId', 'updatedAt'])
        db.createObjectStore('messages', { keyPath: ['userId', 'chatId', 'seq'] })
      }
      if (event.oldVersion < 2) {
        db.createObjectStore('attachments', { keyPath: ['userId', 'chatId', 'messageId', 'index'] })
      }
    }
    req.onsuccess = () => {
      const db = req.result
      // Let a newer version in another tab upgrade the database.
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

async function readKey(userId: string) {
  const db = await openDb()
  const record = await request(db.transaction('keys').objectStore('keys').get(userId)) as { key: CryptoKey } | undefined
  return record?.key
}

// This account's key on this device, created on first use.
export async function deviceKey(userId: string) {
  const existing = await readKey(userId)
  if (existing) return existing
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const db = await openDb()
  const tx = db.transaction('keys', 'readwrite')
  // `add` fails if another tab created a key first; use theirs instead.
  tx.objectStore('keys').add({ userId, key })
  try {
    await committed(tx)
    return key
  } catch (error) {
    const winner = await readKey(userId)
    if (winner) return winner
    throw error
  }
}

// Most recently updated first.
export async function listDeviceChats(userId: string) {
  const db = await openDb()
  const index = db.transaction('chats').objectStore('chats').index('by_userId_and_updatedAt')
  const chats = await request(index.getAll(IDBKeyRange.bound([userId, -Infinity], [userId, Infinity]))) as DeviceChatRecord[]
  return chats.reverse()
}

// In conversation order.
export async function readDeviceMessages(userId: string, chatId: string) {
  const db = await openDb()
  const store = db.transaction('messages').objectStore('messages')
  return await request(store.getAll(IDBKeyRange.bound([userId, chatId, 0], [userId, chatId, Infinity]))) as DeviceMessageRecord[]
}

// One message's files, in order.
export async function readDeviceAttachments(userId: string, chatId: string, messageId: string) {
  const db = await openDb()
  const store = db.transaction('attachments').objectStore('attachments')
  return await request(store.getAll(IDBKeyRange.bound([userId, chatId, messageId, 0], [userId, chatId, messageId, Infinity]))) as DeviceAttachmentRecord[]
}

// Replaces the saved conversation in one transaction, removing messages past
// the new end (a regenerated reply replaces the old one), and adds any new
// attachments. Only replies are ever removed, and they have no attachments.
export async function writeDeviceChat(chat: DeviceChatRecord, messages: DeviceMessageRecord[], attachments: DeviceAttachmentRecord[] = []) {
  const db = await openDb()
  const tx = db.transaction(['chats', 'messages', 'attachments'], 'readwrite')
  const store = tx.objectStore('messages')
  tx.objectStore('chats').put(chat)
  store.delete(IDBKeyRange.bound([chat.userId, chat.chatId, messages.length], [chat.userId, chat.chatId, Infinity]))
  for (const message of messages) store.put(message)
  for (const attachment of attachments) tx.objectStore('attachments').put(attachment)
  await committed(tx)
}

// Deletes a chat and all its messages and attachments in one transaction.
export async function deleteDeviceChat(userId: string, chatId: string) {
  const db = await openDb()
  const tx = db.transaction(['chats', 'messages', 'attachments'], 'readwrite')
  tx.objectStore('chats').delete([userId, chatId])
  tx.objectStore('messages').delete(IDBKeyRange.bound([userId, chatId, 0], [userId, chatId, Infinity]))
  // Arrays sort after strings, so this covers every message ID in the chat.
  tx.objectStore('attachments').delete(IDBKeyRange.bound([userId, chatId], [userId, chatId, []]))
  await committed(tx)
}

// Asks the browser not to evict this site's storage when space runs low. Best
// effort: browsers may decline, and Safari may still delete it after seven
// days without a visit unless the site is added to the Home Screen.
export function requestPersistentStorage() {
  void navigator.storage?.persist?.().catch(() => false)
}
