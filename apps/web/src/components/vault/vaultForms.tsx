import { createContext, useContext, useState, type ReactNode } from 'react'
import { useForm, type AnyFieldApi } from '@tanstack/react-form'
import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { z } from 'zod'
import { api } from '@convex/_generated/api'
import {
  contexts,
  derivePasskeyKey,
  deriveRecoveryKey,
  generateKey,
  generateRecoveryKey,
  parseRecoveryKey,
  unwrapKey,
  wrapKey,
  type EncryptedBlob,
} from '../../lib/vaultCrypto'
import { captureError } from '../../lib/analytics'
import { createPasskey, getPasskeySecret, PasskeyError, type PasskeySecret } from '../../lib/vaultPasskey'
import { DialogDescription, DialogTitle } from '../ui/dialog'

type StoredPasskey = { credentialId: ArrayBuffer, wrappedKey: EncryptedBlob }

export type StoredVault = {
  recoveryWrappedKey: EncryptedBlob
  passkeys: StoredPasskey[]
}

// True while a reply is running in the workspace. Finishing setup or unlock
// remounts the workspace, which stops it, so each screen warns first.
export const ReplyRunningContext = createContext(false)

type VaultFormProps = { userId: string, onUnlock: (masterKey: CryptoKey) => void }

const MASTER_KEY_USAGES: KeyUsage[] = ['wrapKey', 'unwrapKey']

const savedForm = z.object({ saved: z.boolean().refine(Boolean, 'Confirm you’ve saved your recovery key.') })
const recoverForm = z.object({
  recoveryKey: z.string().refine(value => parseRecoveryKey(value) !== null, 'Enter the 64-character recovery key.'),
})

function errorMessage(error: unknown, fallback: string) {
  // Cancelled prompts and unsupported passkeys are expected PasskeyErrors;
  // only one wrapping an unexpected failure has a cause.
  if (!(error instanceof PasskeyError)) captureError(error, 'sync')
  else if (error.cause !== undefined) captureError(error.cause, 'sync_passkey')
  if (error instanceof PasskeyError) return error.message
  return error instanceof ConvexError && typeof error.data === 'string' ? error.data : fallback
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer) {
  if (a.byteLength !== b.byteLength) return false
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  return x.every((byte, i) => byte === y[i])
}

// Wraps the master key under a passkey's PRF output, and returns the
// non-extractable copy used while unlocked.
async function wrapForPasskey(userId: string, masterKey: CryptoKey, secret: PasskeySecret) {
  const passkeyKey = await derivePasskeyKey(secret.prfOutput)
  const wrappedKey = await wrapKey(masterKey, passkeyKey, contexts.passkeyWrap(userId))
  const sessionKey = await unwrapKey(wrappedKey, passkeyKey, contexts.passkeyWrap(userId), MASTER_KEY_USAGES)
  return { passkey: { credentialId: secret.credentialId, wrappedKey }, sessionKey }
}

export function SetupVault({ userId, onUnlock, onCancel }: VaultFormProps & { onCancel: () => void }) {
  const createVault = useMutation(api.vaults.mutations.vault.create)
  // Nothing is uploaded until the recovery key has been saved.
  const [pending, setPending] = useState<{
    recoveryKey: string
    sessionKey: CryptoKey
    args: { recoveryWrappedKey: EncryptedBlob, passkey: StoredPasskey }
  } | null>(null)

  const form = useForm({
    defaultValues: {},
    validators: {
      onSubmitAsync: async () => {
        try {
          const secret = await createPasskey(userId)
          // The master key is created here, once per user, in this browser:
          // 256 random bits from the OS's secure random generator. It's only
          // ever uploaded wrapped (below), never in readable form.
          const masterKey = await generateKey(MASTER_KEY_USAGES)
          const recovery = generateRecoveryKey()
          const recoveryWrappedKey = await wrapKey(masterKey, await deriveRecoveryKey(recovery.bytes), contexts.recoveryWrap(userId))
          const { passkey, sessionKey } = await wrapForPasskey(userId, masterKey, secret)
          setPending({ recoveryKey: recovery.text, sessionKey, args: { recoveryWrappedKey, passkey } })
        } catch (error) {
          return errorMessage(error, 'Unable to set up encryption in this browser.')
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
      title="Sync your chats across devices"
      description="New chats will be encrypted in this browser, then synced so you can unlock them with Face ID, Touch ID or your device PIN on any device that has your passkey. Chats already on this device stay here. The passkey is separate from your wallet, and we can’t reset it."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Waiting for passkey…' : 'Create passkey'}
          </SubmitRow>
        )}
      </form.Subscribe>
      <form.Subscribe selector={state => state.isSubmitting}>
        {isSubmitting => (
          <SecondaryButton disabled={isSubmitting} onClick={onCancel}>Not now, keep chatting</SecondaryButton>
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
      description="If you lose access to your passkey, or use a device that doesn’t have it, this key is the only way to unlock your chats. Store it somewhere safe, like a password manager. It won’t be shown again."
      onSubmit={() => form.handleSubmit()}
    >
      <p className="mt-6 rounded-lg border border-border bg-secondary px-3 py-3 font-mono text-sm break-all text-foreground select-all">{recoveryKey}</p>
      <button
        type="button"
        className="mt-2 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground/90"
        onClick={() => { void navigator.clipboard.writeText(recoveryKey).then(() => setCopied(true)).catch(() => {}) }}
      >{copied ? 'Copied' : 'Copy recovery key'}</button>
      <form.Field name="saved">
        {field => (
          <>
            <label className="mt-6 flex items-center gap-3 text-sm text-foreground/80">
              <input
                type="checkbox"
                name={field.name}
                checked={field.state.value}
                onChange={event => field.handleChange(event.target.checked)}
                className="size-4 accent-brand"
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

export function UnlockVault({ userId, vault, onUnlock, onSkip }: VaultFormProps & { vault: StoredVault, onSkip: () => void }) {
  const [recovering, setRecovering] = useState(false)
  const form = useForm({
    defaultValues: {},
    validators: {
      onSubmitAsync: async () => {
        let secret: PasskeySecret
        try {
          secret = await getPasskeySecret(vault.passkeys.map(passkey => passkey.credentialId))
        } catch (error) {
          return errorMessage(error, 'Unable to use your passkey.')
        }
        const stored = vault.passkeys.find(passkey => sameBytes(passkey.credentialId, secret.credentialId))
        let masterKey: CryptoKey
        try {
          if (!stored) throw new Error('Unknown passkey.')
          masterKey = await unwrapKey(stored.wrappedKey, await derivePasskeyKey(secret.prfOutput), contexts.passkeyWrap(userId), MASTER_KEY_USAGES)
        } catch {
          return 'That passkey can’t unlock your chats. Use your recovery key instead.'
        }
        onUnlock(masterKey)
      },
    },
  })

  if (recovering || vault.passkeys.length === 0) {
    return (
      <RecoverVault
        userId={userId}
        vault={vault}
        onUnlock={onUnlock}
        onCancel={vault.passkeys.length > 0 ? () => setRecovering(false) : undefined}
        onSkip={onSkip}
      />
    )
  }

  return (
    <VaultScreen
      title="Unlock synced chats"
      description="Use your passkey. Synced chats are decrypted in this browser and stay locked on our servers."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Waiting for passkey…' : 'Unlock with passkey'}
          </SubmitRow>
        )}
      </form.Subscribe>
      <SecondaryButton onClick={onSkip}>Not now, keep chatting</SecondaryButton>
      <LinkButton onClick={() => setRecovering(true)}>
        Don’t have your passkey here? Use your recovery key
      </LinkButton>
    </VaultScreen>
  )
}

// Unwraps the master key with the recovery key, then offers to add a passkey
// for this device so it doesn't need the recovery key next time.
function RecoverVault({ userId, vault, onUnlock, onCancel, onSkip }: VaultFormProps & { vault: StoredVault, onCancel?: () => void, onSkip: () => void }) {
  const [recovered, setRecovered] = useState<{ masterKey: CryptoKey, sessionKey: CryptoKey } | null>(null)
  const form = useForm({
    defaultValues: { recoveryKey: '' },
    validators: {
      onSubmit: recoverForm,
      onSubmitAsync: async ({ value }) => {
        try {
          const recoveryKey = await deriveRecoveryKey(parseRecoveryKey(value.recoveryKey)!)
          const unwrap = (extractable: boolean) =>
            unwrapKey(vault.recoveryWrappedKey, recoveryKey, contexts.recoveryWrap(userId), MASTER_KEY_USAGES, extractable)
          // Extractable only so a new passkey can wrap it; the session uses a
          // non-extractable copy.
          setRecovered({ masterKey: await unwrap(true), sessionKey: await unwrap(false) })
        } catch {
          return 'That recovery key doesn’t match this account.'
        }
      },
    },
  })

  if (recovered) {
    return <AddPasskey userId={userId} vault={vault} {...recovered} onUnlock={onUnlock} />
  }

  return (
    <VaultScreen
      title="Recover your chats"
      description="Enter the recovery key you saved when you set up encryption."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Field name="recoveryKey">
        {field => <PasswordField field={field} label="Recovery key" autoComplete="off" autoFocus />}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Checking…' : 'Continue'}
          </SubmitRow>
        )}
      </form.Subscribe>
      {onCancel
        ? <LinkButton onClick={onCancel}>Back to passkey unlock</LinkButton>
        : <SecondaryButton onClick={onSkip}>Not now, keep chatting</SecondaryButton>}
    </VaultScreen>
  )
}

function AddPasskey({ userId, vault, masterKey, sessionKey, onUnlock }: VaultFormProps & {
  vault: StoredVault
  masterKey: CryptoKey
  sessionKey: CryptoKey
}) {
  const addPasskey = useMutation(api.vaults.mutations.vault.addPasskey)
  const form = useForm({
    defaultValues: {},
    validators: {
      onSubmitAsync: async () => {
        try {
          const secret = await createPasskey(userId, vault.passkeys.map(passkey => passkey.credentialId))
          const { passkey } = await wrapForPasskey(userId, masterKey, secret)
          await addPasskey(passkey)
          onUnlock(sessionKey)
        } catch (error) {
          return errorMessage(error, 'Unable to add a passkey. You can skip this for now.')
        }
      },
    },
  })

  return (
    <VaultScreen
      title="Add a passkey for this device"
      description="Next time, unlock with Face ID, Touch ID or your device PIN instead of your recovery key. Your existing chats stay readable."
      onSubmit={() => form.handleSubmit()}
    >
      <form.Subscribe selector={state => [state.isSubmitting, state.errors] as const}>
        {([isSubmitting, errors]) => (
          <SubmitRow error={errors.find(e => typeof e === 'string')} disabled={isSubmitting}>
            {isSubmitting ? 'Waiting for passkey…' : 'Add passkey'}
          </SubmitRow>
        )}
      </form.Subscribe>
      <SecondaryButton onClick={() => onUnlock(sessionKey)}>Not now</SecondaryButton>
    </VaultScreen>
  )
}

// Vault screens render inside a dialog over the workspace.
function VaultScreen({ title, description, onSubmit, children }: {
  title: string
  description: string
  onSubmit?: () => Promise<void>
  children?: ReactNode
}) {
  const replyRunning = useContext(ReplyRunningContext)
  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault()
        void onSubmit?.()
      }}
      className="w-full max-w-sm"
    >
      <DialogTitle className="pr-8 text-xl tracking-tight text-foreground">{title}</DialogTitle>
      <DialogDescription className="mt-2 text-muted-foreground">{description}</DialogDescription>
      {replyRunning && (
        <p role="status" className="mt-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          A reply is still being written. Continuing will stop it, and that reply won’t be saved.
        </p>
      )}
      {children}
    </form>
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
      <label htmlFor={field.name} className="mt-6 block text-xs font-medium text-muted-foreground/75">{label}</label>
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
        className="mt-2 h-10 w-full rounded-lg border border-border bg-secondary px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <FieldError field={field} />
    </>
  )
}

function FieldError({ field }: { field: AnyFieldApi }) {
  const error: unknown = field.state.meta.errors[0]
  const message = typeof error === 'string' ? error : (error as { message?: string } | undefined)?.message
  return message ? <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-200">{message}</p> : null
}

function SubmitRow({ error, disabled, children }: { error?: unknown, disabled: boolean, children: ReactNode }) {
  return (
    <>
      {typeof error === 'string' && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-200">{error}</p>}
      <button
        type="submit"
        disabled={disabled}
        className="mt-6 h-10 w-full rounded-full border border-input bg-foreground/10 text-sm font-medium hover:bg-foreground/20 disabled:opacity-40"
      >{children}</button>
    </>
  )
}

// The way out of a prompt, shown under the main action so it's easy to find.
function SecondaryButton({ onClick, disabled, children }: { onClick: () => void, disabled?: boolean, children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="mt-2 h-10 w-full rounded-full text-sm font-medium text-muted-foreground hover:bg-foreground/5 hover:text-foreground disabled:opacity-40">
      {children}
    </button>
  )
}

function LinkButton({ onClick, disabled, children }: { onClick: () => void, disabled?: boolean, children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="mt-4 w-full text-center text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground/90 disabled:opacity-40">
      {children}
    </button>
  )
}
