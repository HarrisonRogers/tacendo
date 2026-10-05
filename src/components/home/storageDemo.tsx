import { useEffect, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Key01Icon, LockedIcon } from '@hugeicons/core-free-icons'
import DecryptedText from '../effects/decryptedText'

// A sample chat, not real user data. The ciphertext is random base64 sized like real
// AES-256-GCM output (12-byte nonce and 16-byte tag included); it doesn't encrypt anything.
const SAMPLE_CHAT = {
  user: 'Can you help me word an email asking my manager for medical leave?',
  assistant:
    'Of course. Keep it short and factual: the dates you need, that it’s for a medical reason, and an offer to hand over your current work before you go.',
  userCiphertext:
    'lSBkRz+T02Ok3RURD472ilZkZSrVrGvdlkrbNe3Y+cvjCqEbtJPLF9L/U6fdjy0UqdAVjMHlj4zGNd98/bW5yMS993jFi+Tx8RAEOiSgPrtLmDMcoS7O7EuWQTsDvw==',
  assistantCiphertext:
    'PN702srR2KZg+Ul5nzGSKnAi0OjJpfC+2/TR4lp/zy0hzJNnFb3NKWybNgzZ6SM8e3fq7yegbtL2iaMV96XNi0+hrS28kYUhHRw68CG4VFH3+ZBnmXISOUFIeTUbMzgDtaygg0MoU6roCZC65wWs0UIMUgQusHsolt49dRYn9m0aT3+EM83/kvIc4Dv9OXMl6QGMQ9GqC5nEJEo1TyBtdo5/67Upsa1zejCwpJOSmF0/3A==',
}

const BASE64_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const IDLE_STATUS = 'Stored as ciphertext. We can see its size and when it was saved.'
const REFUSAL_STATUS = 'No key here. Only your passkey or recovery key can unlock this chat.'
const REFUSAL_DURATION_MS = 4000

function Ciphertext({ text, attempt }: { text: string; attempt: number }) {
  return (
    <>
      {/* Reading out base64 helps no one, so screen readers get a label instead. */}
      <span className="sr-only">Encrypted message</span>
      <span aria-hidden="true">
        {/* A new key remounts the text, which scrambles it again while it's in view. */}
        <DecryptedText
          key={attempt}
          text={text}
          animateOn="view"
          maxIterations={16}
          speed={50}
          characters={BASE64_CHARACTERS}
          encryptedClassName="opacity-60"
          parentClassName="break-all"
        />
      </span>
    </>
  )
}

export default function StorageDemo() {
  const [attempt, setAttempt] = useState(0)
  const [refusing, setRefusing] = useState(false)

  useEffect(() => {
    if (attempt === 0) return
    const timeout = setTimeout(() => setRefusing(false), REFUSAL_DURATION_MS)
    return () => clearTimeout(timeout)
  }, [attempt])

  const tryToDecrypt = () => {
    setAttempt(current => current + 1)
    setRefusing(true)
  }

  return (
    <div className="grid overflow-hidden rounded-3xl border border-border bg-background md:grid-cols-2">
      <section aria-labelledby="storage-demo-browser" className="flex flex-col bg-card">
        <div className="flex min-h-14 items-center gap-2.5 border-b border-border px-6">
          <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
          <h3 id="storage-demo-browser" className="text-sm font-medium text-foreground">In your browser</h3>
          <span className="ml-auto font-mono text-xs text-muted-foreground">unlocked</span>
        </div>
        <div className="flex grow flex-col gap-4 p-6 text-[15px] leading-relaxed">
          <p className="max-w-[85%] self-end rounded-[18px_18px_6px_18px] bg-foreground/7 px-4 py-3 text-foreground">
            {SAMPLE_CHAT.user}
          </p>
          <p className="max-w-[94%] text-foreground/80">{SAMPLE_CHAT.assistant}</p>
        </div>
        <p className="border-t border-border px-6 py-4 text-[13px] leading-5 text-muted-foreground">
          Decrypted on your device, and only while your chats are unlocked.
        </p>
      </section>

      <section
        aria-labelledby="storage-demo-database"
        className="flex flex-col border-t border-border bg-brand/4 md:border-t-0 md:border-l"
      >
        <div className="flex min-h-14 items-center gap-2.5 border-b border-border px-6">
          <span className="inline-flex text-brand" aria-hidden="true">
            <HugeiconsIcon icon={LockedIcon} size={15} strokeWidth={2} />
          </span>
          <h3 id="storage-demo-database" className="text-sm font-medium text-foreground">In our database</h3>
          <span className="ml-auto font-mono text-xs text-muted-foreground">AES-256-GCM</span>
        </div>
        <div className="flex grow flex-col gap-4 p-6 font-mono text-[13px] leading-6 text-brand">
          <p className="max-w-[85%] self-end rounded-[18px_18px_6px_18px] border border-dashed border-brand/30 px-4 py-3">
            <Ciphertext text={SAMPLE_CHAT.userCiphertext} attempt={attempt} />
          </p>
          <p className="max-w-[94%]">
            <Ciphertext text={SAMPLE_CHAT.assistantCiphertext} attempt={attempt} />
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3">
          <p aria-live="polite" className="min-w-0 flex-[1_1_14rem] text-[13px] leading-5 text-muted-foreground">
            {refusing ? (
              <DecryptedText
                key={attempt}
                text={REFUSAL_STATUS}
                animateOn="view"
                sequential
                speed={20}
                className="text-brand"
                encryptedClassName="text-brand/50"
              />
            ) : (
              IDLE_STATUS
            )}
          </p>
          <button
            type="button"
            onClick={tryToDecrypt}
            disabled={refusing}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brand/35 bg-brand/8 px-4 text-[13px] font-medium text-brand transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none"
          >
            <span className="inline-flex" aria-hidden="true">
              <HugeiconsIcon icon={Key01Icon} size={15} strokeWidth={2} />
            </span>
            Try to decrypt
          </button>
        </div>
      </section>
    </div>
  )
}
