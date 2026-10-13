// Takes the composer's place once a visitor has used their free messages.
export default function GuestLimitCard({ onConnectWallet }: { onConnectWallet: () => void }) {
  return (
    <div role="status" className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-secondary px-6 py-5 text-center sm:flex-row sm:justify-between sm:text-left">
      <div>
        <p className="font-medium">Connect your wallet to continue</p>
        <p className="mt-1 text-sm text-muted-foreground">
          You’re out of free messages. Your chats on this device come with you.
        </p>
      </div>
      <button
        type="button"
        onClick={onConnectWallet}
        className="h-10 shrink-0 rounded-full bg-brand px-5 text-sm font-medium text-brand-foreground transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring active:translate-y-px"
      >Connect wallet</button>
    </div>
  )
}
