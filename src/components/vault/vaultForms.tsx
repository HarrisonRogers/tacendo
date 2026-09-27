import { useState, type ReactNode } from 'react'
import { useForm, type AnyFieldApi } from '@tanstack/react-form'
import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { z } from 'zod'
import { api } from '../../../convex/_generated/api'
import {
  contexts,
  derivePasswordKey,
  deriveRecoveryKey,
  generateKey,
  generateRecoveryKey,
  newPasswordKdf,
  parseRecoveryKey,
  unwrapKey,
  wrapKey,
  type EncryptedBlob,
  type PasswordKdf,
} from '../../lib/vaultCrypto'

export type StoredVault = {
  version: number
  kdf: PasswordKdf
  passwordWrappedKey: EncryptedBlob
  recoveryWrappedKey: EncryptedBlob
}

type VaultFormProps = { userId: string, onUnlock: (masterKey: CryptoKey) => void }

const MASTER_KEY_USAGES: KeyUsage[] = ['wrapKey', 'unwrapKey']

const newPassword = z.string().min(12, 'Use at least 12 characters.').max(256)
const matchingPasswords = <T extends { password: string, confirm: string }>(value: T) => value.password === value.confirm
const passwordsMatch = { message: 'The passwords don’t match.', path: ['confirm'] }

const setupForm = z.object({ password: newPassword, confirm: z.string() }).refine(matchingPasswords, passwordsMatch)
const savedForm = z.object({ saved: z.boolean().refine(Boolean, 'Confirm you’ve saved your recovery key.') })
const unlockForm = z.object({ password: z.string().min(1, 'Enter your encryption password.').max(256) })
const recoverForm = z.object({
  recoveryKey: z.string().refine(value => parseRecoveryKey(value) !== null, 'Enter the 64-character recovery key.'),
  password: newPassword,
  confirm: z.string(),
}).refine(matchingPasswords, passwordsMatch)

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ConvexError && typeof error.data === 'string' ? error.data : fallback
}

// Wraps the master key under a newly derived password key, and returns the
// non-extractable copy used while unlocked.
async function wrapForPassword(userId: string, masterKey: CryptoKey, password: string) {
  const kdf = newPasswordKdf()
  const passwordKey = await derivePasswordKey(password, kdf)
  const passwordWrappedKey = await wrapKey(masterKey, passwordKey, contexts.passwordWrap(userId))
  const sessionKey = await unwrapKey(passwordWrappedKey, passwordKey, contexts.passwordWrap(userId), MASTER_KEY_USAGES)
  return { kdf, passwordWrappedKey, sessionKey }
}

export function SetupVault({ userId, onUnlock }: VaultFormProps) {
  const createVault = useMutation(api.vaults.mutations.vault.create)
  // Nothing is uploaded until the recovery key has been saved.
  const [pending, setPending] = useState<{
    recoveryKey: string
    sessionKey: CryptoKey
    args: { kdf: PasswordKdf, passwordWrappedKey: EncryptedBlob, recoveryWrappedKey: EncryptedBlob }
  } | null>(null)

  const form = useForm({
    defaultValues: { password: '', confirm: '' },
    validators: {
      onSubmit: setupForm,
      onSubmitAsync: async ({ value }) => {
        try {
          const masterKey = await generateKey(MASTER_KEY_USAGES)
          const recovery = generateRecoveryKey()
          const recoveryWrappedKey = await wrapKey(masterKey, await deriveRecoveryKey(recovery.bytes), contexts.recoveryWrap(userId))
          const { kdf, passwordWrappedKey, sessionKey } = await wrapForPassword(userId, masterKey, value.password)
          setPending({ recoveryKey: recovery.text, sessionKey, args: { kdf, passwordWrappedKey, recoveryWrappedKey } })
        } catch {
          return 'Unable to set up encryption in this browser.'
        }
      },
    },
  })

  if (pending) {
    return (
      <SaveRecoveryKey
        recoveryKey={pending.recoveryKey}
        onSaved={async () => {
          await createVault(pending.args)
          onUnlock(pending.sessionKey)
        }}
      />
    )
  }

  return (
    <VaultScreen
      title="Protect your chat history"
      description="Your chats are encrypted in this browser before they’re saved. Choose an encryption password to unlock them on any device. It’s separate from your wallet and we can’t reset it."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Field name="password">
        {field => <PasswordField field={field} label="Encryption password" autoComplete="new-password" autoFocus />}
      </form.Field>
      <form.Field name="confirm">
        {field => <PasswordField field={field} label="Confirm password" autoComplete="new-password" />}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Generating keys…' : 'Continue'}
          </SubmitRow>
        )}
      </form.Subscribe>
    </VaultScreen>
  )
}

function SaveRecoveryKey({ recoveryKey, onSaved }: { recoveryKey: string, onSaved: () => Promise<void> }) {
  const [copied, setCopied] = useState(false)
  const form = useForm({
    defaultValues: { saved: false },
    validators: {
      onSubmit: savedForm,
      onSubmitAsync: async () => {
        try {
          await onSaved()
        } catch (error) {
          return errorMessage(error, 'Unable to save your encryption keys. Please retry.')
        }
      },
    },
  })

  return (
    <VaultScreen
      title="Save your recovery key"
      description="If you forget your encryption password, this key is the only way to recover your chats. Store it somewhere safe, like a password manager. It won’t be shown again."
      onSubmit={() => form.handleSubmit()}
    >
      <p className="mt-6 rounded-lg border border-white/10 bg-[#242129] px-3 py-3 font-mono text-sm break-all text-zinc-100 select-all">{recoveryKey}</p>
      <button
        type="button"
        className="mt-2 text-xs text-zinc-400 underline underline-offset-4 hover:text-zinc-200"
        onClick={() => { void navigator.clipboard.writeText(recoveryKey).then(() => setCopied(true)).catch(() => {}) }}
      >{copied ? 'Copied' : 'Copy recovery key'}</button>
      <form.Field name="saved">
        {field => (
          <>
            <label className="mt-6 flex items-center gap-3 text-sm text-zinc-300">
              <input
                type="checkbox"
                name={field.name}
                checked={field.state.value}
                onChange={event => field.handleChange(event.target.checked)}
                className="size-4 accent-[#b39dff]"
              />
              I’ve saved my recovery key
            </label>
            <FieldError field={field} />
          </>
        )}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.errors, state.values.saved] as const}>
        {([isSubmitting, errors, saved]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting || !saved}>
            {isSubmitting ? 'Saving…' : 'Finish setup'}
          </SubmitRow>
        )}
      </form.Subscribe>
    </VaultScreen>
  )
}

export function UnlockVault({ userId, vault, onUnlock }: VaultFormProps & { vault: StoredVault }) {
  const [recovering, setRecovering] = useState(false)
  const form = useForm({
    defaultValues: { password: '' },
    validators: {
      onSubmit: unlockForm,
      onSubmitAsync: async ({ value }) => {
        let masterKey: CryptoKey
        try {
          const passwordKey = await derivePasswordKey(value.password, vault.kdf)
          masterKey = await unwrapKey(vault.passwordWrappedKey, passwordKey, contexts.passwordWrap(userId), MASTER_KEY_USAGES)
        } catch {
          return 'Incorrect encryption password.'
        }
        onUnlock(masterKey)
      },
    },
  })

  if (recovering) {
    return <RecoverVault userId={userId} vault={vault} onUnlock={onUnlock} onCancel={() => setRecovering(false)} />
  }

  return (
    <VaultScreen
      title="Unlock your chats"
      description="Enter your encryption password. Your chats are decrypted in this browser and stay locked on our servers."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Field name="password">
        {field => <PasswordField field={field} label="Encryption password" autoComplete="current-password" autoFocus />}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Unlocking…' : 'Unlock'}
          </SubmitRow>
        )}
      </form.Subscribe>
      <button type="button" onClick={() => setRecovering(true)} className="mt-4 w-full text-center text-xs text-zinc-400 underline underline-offset-4 hover:text-zinc-200">
        Forgot your password? Use your recovery key
      </button>
    </VaultScreen>
  )
}

// Unwraps the same master key with the recovery key and rewraps it under a new
// password, so existing history stays readable.
function RecoverVault({ userId, vault, onUnlock, onCancel }: VaultFormProps & { vault: StoredVault, onCancel: () => void }) {
  const setPassword = useMutation(api.vaults.mutations.vault.setPassword)
  const form = useForm({
    defaultValues: { recoveryKey: '', password: '', confirm: '' },
    validators: {
      onSubmit: recoverForm,
      onSubmitAsync: async ({ value }) => {
        let masterKey: CryptoKey
        try {
          const recoveryKey = await deriveRecoveryKey(parseRecoveryKey(value.recoveryKey)!)
          // Extractable only for this rewrap; the session uses a non-extractable copy.
          masterKey = await unwrapKey(vault.recoveryWrappedKey, recoveryKey, contexts.recoveryWrap(userId), MASTER_KEY_USAGES, true)
        } catch {
          return 'That recovery key doesn’t match this account.'
        }
        try {
          const { kdf, passwordWrappedKey, sessionKey } = await wrapForPassword(userId, masterKey, value.password)
          await setPassword({ expectedVersion: vault.version, kdf, passwordWrappedKey })
          onUnlock(sessionKey)
        } catch (error) {
          return errorMessage(error, 'Unable to set your new password. Please retry.')
        }
      },
    },
  })

  return (
    <VaultScreen
      title="Recover your chats"
      description="Enter your recovery key and choose a new encryption password. Your existing chats stay readable."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Field name="recoveryKey">
        {field => <PasswordField field={field} label="Recovery key" autoComplete="off" autoFocus />}
      </form.Field>
      <form.Field name="password">
        {field => <PasswordField field={field} label="New encryption password" autoComplete="new-password" />}
      </form.Field>
      <form.Field name="confirm">
        {field => <PasswordField field={field} label="Confirm new password" autoComplete="new-password" />}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Recovering…' : 'Recover and unlock'}
          </SubmitRow>
        )}
      </form.Subscribe>
      <button type="button" onClick={onCancel} className="mt-4 w-full text-center text-xs text-zinc-400 underline underline-offset-4 hover:text-zinc-200">
        Back to password unlock
      </button>
    </VaultScreen>
  )
}

export function VaultScreen({ title, description, onSubmit, children }: {
  title: string
  description: string
  onSubmit?: () => Promise<void>
  children?: ReactNode
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#120f17] px-6 py-12 text-zinc-100">
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault()
          void onSubmit?.()
        }}
        className="w-full max-w-sm"
      >
        <h1 className="font-heading text-2xl font-medium tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-zinc-400">{description}</p>
        {children}
      </form>
    </main>
  )
}

function PasswordField({ field, label, autoComplete, autoFocus }: {
  field: AnyFieldApi
  label: string
  autoComplete: string
  autoFocus?: boolean
}) {
  return (
    <>
      <label htmlFor={field.name} className="mt-6 block text-xs font-medium text-zinc-500">{label}</label>
      <input
        id={field.name}
        name={field.name}
        type="password"
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        spellCheck={false}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChange={event => field.handleChange(event.target.value)}
        className="mt-2 h-10 w-full rounded-lg border border-white/10 bg-[#242129] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-white/30"
      />
      <FieldError field={field} />
    </>
  )
}

function FieldError({ field }: { field: AnyFieldApi }) {
  const error: unknown = field.state.meta.errors[0]
  const message = typeof error === 'string' ? error : (error as { message?: string } | undefined)?.message
  return message ? <p role="alert" className="mt-2 text-sm text-red-200">{message}</p> : null
}

function SubmitRow({ error, disabled, children }: { error?: unknown, disabled: boolean, children: ReactNode }) {
  return (
    <>
      {typeof error === 'string' && <p role="alert" className="mt-4 text-sm text-red-200">{error}</p>}
      <button
        type="submit"
        disabled={disabled}
        className="mt-6 h-10 w-full rounded-full border border-white/15 bg-white/10 text-sm font-medium hover:bg-white/20 disabled:opacity-40"
      >{children}</button>
    </>
  )
}
