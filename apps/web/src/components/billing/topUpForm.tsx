import { useEffect, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { Link } from '@tanstack/react-router'
import { useAction } from 'convex/react'
import { ConvexError } from 'convex/values'
import type { AppKit } from '@reown/appkit'
import { z } from 'zod'
import { api } from '@convex/_generated/api'
import { captureError } from '../../lib/analytics'
import { NETWORK_LABELS, toBaseUnits, type BillingNetworkConfig } from '../../lib/billing'
import { buildTokenTransfer, TransferError } from '../../lib/solanaTransfer'
import { connectWallet, loadAppKit, sendTransaction } from '../../lib/wallet'
import { useTheme } from '../theme/themeProvider'
import { shortAddress } from '../sidebar/walletAvatar'

const PRESETS = ['5', '10', '25', '50']
const MIN_AMOUNT = 1
const MAX_AMOUNT = 1000

const topUpForm = z.object({
  amount: z.string().trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter an amount like 10 or 12.50.')
    .refine(value => Number(value) >= MIN_AMOUNT, `The minimum top-up is $${MIN_AMOUNT}.`)
    .refine(value => Number(value) <= MAX_AMOUNT, `The maximum top-up is $${MAX_AMOUNT}.`),
  asset: z.enum(['USDC', 'USDT']),
})

// A transfer the wallet sent but Convex hasn't recorded yet. Kept on this
// device so a failed submission can be retried instead of losing the credit.
// Holds only public on-chain data.
const sentPayment = z.object({
  network: z.enum(['solana:mainnet', 'solana:devnet']),
  asset: z.enum(['USDC', 'USDT']),
  transactionId: z.string(),
  payerAddress: z.string(),
})
type SentPayment = z.infer<typeof sentPayment>

const RECORD_RETRY = 'Your payment was sent, but it couldn’t be registered yet. Retry to add your credit; you won’t be charged again.'

const sentPaymentKey = (userId: string) => `private-ai:sent-payment:${userId}`

function loadSentPayment(userId: string) {
  try {
    const raw = localStorage.getItem(sentPaymentKey(userId))
    return raw ? sentPayment.parse(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function storeSentPayment(userId: string, payment: SentPayment | null) {
  try {
    if (payment) localStorage.setItem(sentPaymentKey(userId), JSON.stringify(payment))
    else localStorage.removeItem(sentPaymentKey(userId))
  } catch {
    // Storage may be unavailable; the submission still goes ahead.
  }
}

// The wallet connected through AppKit in this browser, which may differ from
// the one the account signs in with.
function useConnectedWallet() {
  const { resolvedTheme } = useTheme()
  const [kit, setKit] = useState<AppKit | null>(null)
  const [address, setAddress] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    loadAppKit(resolvedTheme).then(loaded => {
      if (cancelled) return
      setKit(loaded)
      setAddress(loaded.getAddress('solana') ?? null)
      unsubscribe = loaded.subscribeAccount(account => {
        setAddress(account.isConnected ? account.address ?? null : null)
      }, 'solana')
    }, () => {})
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  return { kit, address }
}

type TopUpFormProps = {
  network: BillingNetworkConfig
  testnet: boolean
  // The signed-in wallet; payments must come from it.
  walletAddress: string
  userId: string
}

export default function TopUpForm({ network, testnet, walletAddress, userId }: TopUpFormProps) {
  const submitPayment = useAction(api.billing.actions.payments.submit)
  const prepareTransfer = useAction(api.billing.actions.payments.prepare)
  const connected = useConnectedWallet()
  const kit = connected.address === walletAddress ? connected.kit : null
  const [unrecorded, setUnrecorded] = useState(() => loadSentPayment(userId))
  const [recording, setRecording] = useState(false)
  // A final error from retrying an unregistered payment.
  const [recordError, setRecordError] = useState<string | null>(null)

  // Hands a sent payment to Convex, returning an error to show or null. App
  // errors are final, so the payment is forgotten; anything else is kept on
  // this device for a retry.
  const record = async (payment: SentPayment) => {
    storeSentPayment(userId, payment)
    try {
      await submitPayment(payment)
    } catch (error) {
      // Sent on-chain but not credited yet.
      captureError(error, 'payment_record')
      if (error instanceof ConvexError && typeof error.data === 'string') {
        storeSentPayment(userId, null)
        setUnrecorded(null)
        return error.data
      }
      setUnrecorded(payment)
      return RECORD_RETRY
    }
    storeSentPayment(userId, null)
    setUnrecorded(null)
    return null
  }

  const retryRecord = async (payment: SentPayment) => {
    setRecording(true)
    const error = await record(payment)
    setRecordError(error === RECORD_RETRY ? null : error)
    setRecording(false)
  }

  // Picks up a payment left unregistered by an earlier visit, once per account.
  useEffect(() => {
    const pending = loadSentPayment(userId)
    if (pending) void retryRecord(pending)
  }, [userId])

  const form = useForm({
    defaultValues: { amount: '10', asset: network.tokens[0]?.asset ?? 'USDC' },
    validators: {
      onSubmit: topUpForm,
      // Paying is the async submit validator, so a failure surfaces as a form
      // error. Runs only once the schema passes.
      onSubmitAsync: async ({ value }) => {
        setRecordError(null)
        if (!kit) return 'Connect your wallet to pay.'
        const token = network.tokens.find(candidate => candidate.asset === value.asset)
        if (!token) return `${value.asset} isn’t accepted here.`
        let transactionId: string
        try {
          const transaction = await buildTokenTransfer({
            network,
            token,
            payer: walletAddress,
            amount: toBaseUnits(value.amount, token.decimals),
            prepare: sourceAccount => prepareTransfer({
              network: network.network,
              asset: token.asset,
              payerAddress: walletAddress,
              sourceAccount,
            }).catch((error: unknown) => {
              captureError(error, 'payment_prepare')
              throw new TransferError(error instanceof ConvexError && typeof error.data === 'string'
                ? error.data
                : 'Couldn’t reach the Solana network. Please retry.')
            }),
          })
          transactionId = await sendTransaction(kit, transaction, network.network)
        } catch (error) {
          // TransferErrors are already reported, or expected (not enough funds).
          if (!(error instanceof TransferError)) captureError(error, 'payment_send')
          return error instanceof TransferError
            ? error.message
            : 'The payment wasn’t sent. If you rejected it in your wallet, try again when you’re ready.'
        }
        const error = await record({
          network: network.network,
          asset: value.asset,
          transactionId,
          payerAddress: walletAddress,
        })
        return error ?? undefined
      },
    },
  })

  if (unrecorded) {
    return (
      <div role="alert" className="mt-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
        <p>{recording ? 'Registering your payment…' : RECORD_RETRY}</p>
        <button
          type="button"
          disabled={recording}
          onClick={() => { void retryRecord(unrecorded) }}
          className="mt-2 font-medium underline underline-offset-4 disabled:opacity-40"
        >{recording ? 'Registering…' : 'Retry'}</button>
      </div>
    )
  }

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="mt-4"
    >
      {recordError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-200">{recordError}</p>}
      <form.Field name="amount">
        {field => (
          <>
            <label htmlFor={field.name} className="block text-xs font-medium text-muted-foreground/75">Amount (USD)</label>
            <div className="mt-2 flex gap-2">
              {PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={field.state.value === preset}
                  onClick={() => field.handleChange(preset)}
                  className="h-10 flex-1 rounded-lg border border-border bg-secondary text-sm font-medium text-foreground/80 hover:bg-secondary/80 aria-pressed:border-foreground/40 aria-pressed:text-foreground"
                >${preset}</button>
              ))}
            </div>
            <div className="relative mt-2">
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <input
                id={field.name}
                name={field.name}
                inputMode="decimal"
                autoComplete="off"
                value={field.state.value}
                onChange={event => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={field.state.meta.errors.length > 0}
                className="h-10 w-full rounded-lg border border-border bg-secondary pr-3 pl-7 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {field.state.meta.errors[0] && (
              <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-200">{field.state.meta.errors[0].message}</p>
            )}
          </>
        )}
      </form.Field>

      {network.tokens.length > 1 && (
        <form.Field name="asset">
          {field => (
            <fieldset className="mt-4">
              <legend className="text-xs font-medium text-muted-foreground/75">Pay with</legend>
              <div className="mt-2 flex gap-2">
                {network.tokens.map(token => (
                  <button
                    key={token.asset}
                    type="button"
                    aria-pressed={field.state.value === token.asset}
                    onClick={() => field.handleChange(token.asset)}
                    className="h-10 flex-1 rounded-lg border border-border bg-secondary text-sm font-medium text-foreground/80 hover:bg-secondary/80 aria-pressed:border-foreground/40 aria-pressed:text-foreground"
                  >{token.asset}</button>
                ))}
              </div>
            </fieldset>
          )}
        </form.Field>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        {testnet
          ? `Test mode: pays with test ${network.tokens.map(token => token.asset).join(' or ')} on ${NETWORK_LABELS[network.network]}, so turn on your wallet’s testnet mode. `
          : `Paid on ${NETWORK_LABELS[network.network]}. 1 ${network.tokens[0]?.asset ?? 'USDC'} adds $1 of credit. `}
        Your wallet also charges a small network fee in SOL.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        You’re buying prepaid usage credits. Before confirming, read the payment and refund terms in our{' '}
        <Link to="/terms" hash="credits" target="_blank" rel="noopener noreferrer" className="text-link underline underline-offset-4">Terms & conditions (opens in a new tab)</Link>.
        {' '}Confirmed blockchain transfers cannot be cancelled; your statutory refund rights still apply.
      </p>

      {!kit && (
        <div role="status" className="mt-4 flex items-center justify-between gap-3 text-sm text-amber-800 dark:text-amber-200">
          <p>Connect {shortAddress(walletAddress)} in this browser to pay.</p>
          <button
            type="button"
            disabled={!connected.kit}
            onClick={() => { if (connected.kit) void connectWallet(connected.kit) }}
            className="shrink-0 rounded-md px-2 py-1 font-medium underline underline-offset-4"
          >Connect</button>
        </div>
      )}

      <form.Subscribe selector={state => [state.isSubmitting, state.isSubmitSuccessful, state.values, state.errors] as const}>
        {([isSubmitting, isSubmitSuccessful, values, errors]) => {
          const error = errors.find(e => typeof e === 'string')
          return (
            <>
              {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-200">{error}</p>}
              <div className="mt-4 flex items-center gap-4">
                <button
                  type="submit"
                  disabled={isSubmitting || !kit}
                  className="h-10 rounded-full border border-input bg-foreground/10 px-6 text-sm font-medium hover:bg-foreground/20 disabled:opacity-40"
                >
                  {isSubmitting ? 'Confirm in your wallet…' : `Pay ${values.amount.trim() || '0'} ${values.asset}`}
                </button>
              </div>
              <p role="status" className="mt-3 text-sm text-muted-foreground">
                {isSubmitSuccessful && !isSubmitting
                  ? 'Payment sent. Your credit is added once the network confirms it, usually within a minute.'
                  : ''}
              </p>
            </>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
