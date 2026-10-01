import { useQuery } from 'convex/react'
import { ExternalLinkIcon } from 'lucide-react'
import { api } from '../../../convex/_generated/api'
import { explorerUrl, formatUsd, isSolanaNetwork, NETWORK_LABELS, usedFraction } from '../../lib/billing'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import TopUpForm from './topUpForm'

type CreditsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  // The signed-in wallet, which pays for top-ups.
  walletAddress: string
  userId: string
}

// Sections mount only while the dialog is open, so payments and network
// config are fetched on open.
export default function CreditsDialog({ open, onOpenChange, walletAddress, userId }: CreditsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <div>
          <DialogTitle className="pr-8 text-xl tracking-tight">Credits</DialogTitle>
          <DialogDescription className="mt-2 text-muted-foreground">
            Prepaid credit for chats. Each reply is charged for the tokens it uses.
          </DialogDescription>
        </div>
        <BalanceSection />
        <TopUpSection walletAddress={walletAddress} userId={userId} />
        <RecentPayments />
      </DialogContent>
    </Dialog>
  )
}

function BalanceSection() {
  const account = useQuery(api.billing.queries.account.get)

  if (!account) {
    return (
      <section aria-label="Balance" aria-busy>
        <div className="h-9 w-32 animate-pulse rounded-lg bg-accent" />
        <div className="mt-4 h-2 animate-pulse rounded-full bg-accent" />
      </section>
    )
  }

  const { availableUsdNanos: available, reservedUsdNanos: reserved, topUpBalanceUsdNanos: topUpBalance } = account
  const used = usedFraction(available, topUpBalance)
  const percent = Math.round(used * 100)
  const caption = available <= 0n
    ? 'You’re out of credit. Top up to keep chatting.'
    : topUpBalance !== null && topUpBalance > available
      ? `${formatUsd(topUpBalance - available)} used of ${formatUsd(topUpBalance)} since your last top-up.`
      : topUpBalance !== null
        ? 'None used since your last top-up.'
        : ''

  return (
    <section aria-labelledby="balance-heading">
      <h3 id="balance-heading" className="text-sm font-medium text-foreground/90">Balance</h3>
      <p className="mt-2 flex items-baseline justify-between gap-3">
        <span className="font-heading text-3xl font-medium tracking-tight tabular-nums">{formatUsd(available < 0n ? 0n : available)}</span>
        <span className="text-sm text-muted-foreground">available</span>
      </p>
      <div
        role="meter"
        aria-label="Credit used since your last top-up"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}% used`}
        className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${
            used >= 1 ? 'bg-red-500' : used >= 0.9 ? 'bg-amber-500' : 'bg-brand'
          }`}
          style={{ width: `${used * 100}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {caption}
        {reserved > 0n && ` ${formatUsd(reserved)} is held for a reply in progress.`}
      </p>
    </section>
  )
}

function TopUpSection({ walletAddress, userId }: { walletAddress: string, userId: string }) {
  const config = useQuery(api.billing.queries.config.get)
  // Ethereum top-ups need a linked Ethereum wallet, which isn't supported yet.
  const network = config?.networks.find(isSolanaNetwork)

  return (
    <section aria-labelledby="top-up-heading">
      <h3 id="top-up-heading" className="text-sm font-medium text-foreground/90">Top up</h3>
      {!config ? (
        <div className="mt-4 h-24 animate-pulse rounded-lg bg-accent" aria-busy />
      ) : !network ? (
        <p className="mt-1 text-sm text-muted-foreground">Top-ups aren’t available right now.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            Pay with {network.tokens.map(token => token.asset).join(' or ')} from your wallet.
          </p>
          <TopUpForm network={network} testnet={config.mode === 'testnet'} walletAddress={walletAddress} userId={userId} />
        </>
      )}
    </section>
  )
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const failureLabels = {
  notFound: 'Not confirmed',
  invalidTransfer: 'Not a valid payment',
}

function RecentPayments() {
  const payments = useQuery(api.billing.queries.payments.recent)
  if (!payments?.length) return null

  return (
    <section aria-labelledby="recent-payments-heading">
      <h3 id="recent-payments-heading" className="text-sm font-medium text-foreground/90">Recent top-ups</h3>
      <ul className="mt-3 divide-y divide-border/60">
        {payments.map(payment => (
          <li key={payment._id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm text-foreground/90 tabular-nums">
                {payment.creditUsdNanos !== undefined ? formatUsd(payment.creditUsdNanos) : payment.asset}
              </p>
              <p className="text-xs text-muted-foreground">
                {payment.asset} on {NETWORK_LABELS[payment.network]} · {dateFormat.format(payment._creationTime)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className={`text-xs font-medium ${
                payment.status === 'credited'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : payment.status === 'pending'
                    ? 'text-amber-700 dark:text-amber-200'
                    : 'text-red-700 dark:text-red-200'
              }`}>
                {payment.status === 'credited'
                  ? 'Added'
                  : payment.status === 'pending'
                    ? 'Confirming…'
                    : failureLabels[payment.failureReason ?? 'notFound']}
              </span>
              <a
                href={explorerUrl(payment.network, payment.transactionId)}
                target="_blank"
                rel="noreferrer noopener"
                aria-label="View transaction"
                className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground [&>svg]:size-3.5"
              >
                <ExternalLinkIcon />
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
