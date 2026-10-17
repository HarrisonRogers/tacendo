import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import type { IconSvgElement } from '@hugeicons/react'
import {
  Alert02Icon,
  ArrowDataTransferHorizontalIcon,
  CheckmarkBadge01Icon,
  Chip02Icon,
  FileSearchIcon,
  LockedIcon,
  Route01Icon,
  Shield01Icon,
  SplitIcon,
  UserIcon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'

export const docsTitle = 'Security & privacy'
export const docsDescription =
  'How Tacendo encrypts and handles your chats, and what you are trusting when you use it.'

type DocsSection = {
  id: string
  label: string
  title: string
  icon: IconSvgElement
  body: ReactNode
}

export type DocsGroup = {
  label: string
  sections: DocsSection[]
}

// Keep every claim here in sync with the code it describes: src/lib/e2ee.ts,
// src/lib/confidentialGateway.ts, src/lib/confidentialTransport.ts, src/server/chat.server.ts,
// src/server/auth.server.ts, src/components/chat/workspace/, src/lib/vaultCrypto.ts,
// src/hooks/useEncryptedHistory.ts, src/lib/deviceHistoryStore.ts and convex/schema.ts.
// Messages are encrypted in the browser to Phala's attested gateway, which decrypts them
// inside its TEE. Don't claim that the gateway or the model can't read them, that the
// browser pins the TLS channel to the attestation, or that the web app's code is verified.

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground/50">{children}</ul>
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-foreground/7 px-1.5 py-0.5 text-[0.875em] text-foreground/90">{children}</code>
}

function Note({ children }: { children: ReactNode }) {
  return (
    <aside className="rounded-xl border border-brand/20 bg-brand/5 px-4 py-3 text-foreground/80">
      {children}
    </aside>
  )
}

const REQUEST_PATH = [
  { name: 'Your browser', detail: 'Encrypts to the attested gateway' },
  { name: 'Tacendo server', detail: 'Checks sign-in, relays ciphertext' },
  { name: 'Phala gateway (TEE)', detail: 'Decrypts inside its TEE' },
  { name: 'Selected model (TEE)', detail: 'Runs on a verified server' },
]
const REQUEST_PATH_CAPTION =
  'Each hop uses HTTPS (TLS). Inside it, your messages and the model’s replies are encrypted between your browser and Phala’s gateway, so our server only relays ciphertext.'

function RequestPath() {
  return (
    <figure className="space-y-3">
      <ol className="grid gap-2 sm:grid-cols-4">
        {REQUEST_PATH.map((step, index) => (
          <li key={step.name} className="relative rounded-xl border border-border/80 bg-foreground/3 px-3 py-3">
            <span className="block text-xs text-muted-foreground/75">Step {index + 1}</span>
            <span className="block text-sm font-medium text-foreground">{step.name}</span>
            <span className="mt-1 block text-xs leading-5 text-muted-foreground">{step.detail}</span>
          </li>
        ))}
      </ol>
      <figcaption className="text-xs text-muted-foreground/75">{REQUEST_PATH_CAPTION}</figcaption>
    </figure>
  )
}
RequestPath.markdown = () => [
  REQUEST_PATH.map((step, index) => `${index + 1}. **${step.name}**: ${step.detail}`).join('\n'),
  REQUEST_PATH_CAPTION,
].join('\n\n')

const TRUSTED_PARTIES = [
  {
    name: 'Phala and the hardware vendors',
    role: 'Phala’s gateway decrypts your messages inside a TEE and forwards them to a verified confidential model server. You’re trusting their TEE hardware, Intel’s and NVIDIA’s attestation, and that the gateway runs as published.',
  },
  {
    name: 'Tacendo (us)',
    role: 'Our server relays your messages and replies as ciphertext it can’t read. It sees which model you chose, each request’s size and shape (such as how many messages and images it has), token usage and timing. You’re still trusting us to serve this web app’s code honestly, since that code does the encrypting.',
  },
  {
    name: 'Our hosting provider',
    role: 'Runs our server and may record request details such as IP addresses and timing.',
  },
  {
    name: 'Our authentication service',
    role: 'Handles wallet sign-in and sessions. Chat content is not sent to it for authentication.',
  },
  {
    name: 'Our database service',
    role: 'Stores account and billing records, preferences, and encrypted chat history. It can’t read saved messages or chat titles, but can see account ownership, record counts, sizes and when they were saved.',
  },
]

export const docsGroups: DocsGroup[] = [
  {
    label: 'Overview',
    sections: [
      {
        id: 'at-a-glance',
        label: 'At a glance',
        title: 'How Tacendo protects your chats',
        icon: Shield01Icon,
        body: (
          <>
            <p>
              Tacendo’s models run through Phala on confidential computing hardware{' '}
              (<strong className="font-medium text-foreground">TEEs</strong>) with isolated, encrypted
              memory. Your browser encrypts each message for Phala’s attested gateway before it
              leaves your device.
            </p>
            <List>
              <li>Messages, attachments and replies are encrypted between your browser and Phala’s gateway, so our server relays them without being able to read them.</li>
              <li>Before sending, your browser checks the gateway’s hardware attestation. After each reply, it checks the gateway’s signed receipt and warns you if it doesn’t match.</li>
              <li>Saved chats are encrypted in your browser with a key only you can unlock, so our database can’t read them.</li>
              <li>We don’t intentionally log what you write or what the model replies.</li>
              <li>You sign in with a Solana wallet. We don’t ask for an email address or name.</li>
            </List>
            <RequestPath />
          </>
        ),
      },
      {
        id: 'limits',
        label: 'What we don’t claim',
        title: 'What we don’t claim',
        icon: Alert02Icon,
        body: (
          <>
            <p>
              We want you to trust us for the right reasons, so here are the limits of what this
              app does today:
            </p>
            <List>
              <li>
                <strong className="font-medium text-foreground">The gateway and the model read your messages.</strong>{' '}
                Encryption ends inside Phala’s gateway, which decrypts each message in its TEE and
                passes it to the model’s TEE. That’s what lets the model answer, so the protection
                there comes from the hardware, not from encryption.
              </li>
              <li>
                <strong className="font-medium text-foreground">Our server still sees metadata.</strong>{' '}
                It can’t read your messages, but it sees which model you chose, how big each
                request is, how many messages and images it carries, token usage and timing.
              </li>
              <li>
                <strong className="font-medium text-foreground">You trust the code we serve.</strong>{' '}
                The encryption runs in this web app, which our server delivers. A compromised
                server or malicious code on the page could change it, and your device could read
                chats while they’re unlocked.
              </li>
              <li>
                <strong className="font-medium text-foreground">Attestation checks have limits.</strong>{' '}
                Your browser verifies that the gateway’s key belongs to genuine TDX hardware
                and that each reply’s receipt matches, but a browser can’t see which TLS
                certificate it connected with, and the gateway’s software release isn’t checked
                against a reviewed list.
              </li>
              <li>
                <strong className="font-medium text-foreground">Decisions aren’t end-to-end encrypted.</strong>{' '}
                Questions asked on the Decide page reach our server over HTTPS as readable text, and
                our server passes them to the decision model’s TEE. See{' '}
                <Link to="/docs" hash="decisions" className="text-link underline decoration-link-underline underline-offset-4">Decision models</Link>.
              </li>
              <li>
                <strong className="font-medium text-foreground">We don’t set other companies’ policies.</strong>{' '}
                Phala’s data retention and our hosting provider’s logging are covered by their
                own terms.
              </li>
              <li>
                <strong className="font-medium text-foreground">TEEs are strong, but they have had flaws.</strong>{' '}
                Researchers have found side-channel attacks and firmware bugs in them before.
                They make it much harder to see your data, not impossible.
              </li>
            </List>
          </>
        ),
      },
    ],
  },
  {
    label: 'Encryption',
    sections: [
      {
        id: 'in-transit',
        label: 'In transit',
        title: 'Encryption in transit',
        icon: ArrowDataTransferHorizontalIcon,
        body: (
          <>
            <p>
              Your browser connects to Tacendo, which connects to Phala over TLS, the same
              encryption behind the padlock in your browser’s address bar. On top of TLS, every
              message is encrypted in your browser for Phala’s gateway.
            </p>
            <List>
              <li>
                <strong className="font-medium text-foreground">The gateway’s key:</strong> your
                browser fetches Phala’s attestation report directly from Phala with a fresh random
                challenge, checks its Intel TDX quote, and takes the encryption key the quote vouches
                for. Our server isn’t involved, so it can’t substitute a key of its own.
              </li>
              <li>
                <strong className="font-medium text-foreground">Each message:</strong> the text,
                attached files and earlier replies are each encrypted with a fresh X25519 key
                exchange and AES-256-GCM, bound to the model, the request and the field they belong
                to. The reply is encrypted back to a key your browser makes for that request
                and never shares.
              </li>
              <li>
                <strong className="font-medium text-foreground">Browser to Tacendo to Phala:</strong> the
                encrypted request and a short-lived sign-in token go to <Code>/api/chat</Code>. The
                server checks the token, the model and your credit, then forwards the request
                unchanged with an API key that stays on the server. It refuses requests with
                readable content.
              </li>
              <li>
                <strong className="font-medium text-foreground">Checking the reply:</strong> Phala
                signs a receipt inside its TEE recording what it received and sent. Your browser
                checks that receipt against what it sent and got back, and that a verified
                confidential server answered. If anything doesn’t match, the reply is marked as
                unverified.
              </li>
              <li>
                Chat responses include <Code>Cache-Control: no-store</Code>, which tells browsers
                and proxies not to keep a copy.
              </li>
            </List>
            <Note>
              Encryption protects your messages from our server and anyone watching the network.
              Phala’s gateway and the model decrypt them inside TEEs to answer you, where hardware
              isolation protects them instead.
            </Note>
          </>
        ),
      },
      {
        id: 'in-use',
        label: 'In use (TEEs)',
        title: 'Encryption in use: trusted execution environments',
        icon: Chip02Icon,
        body: (
          <>
            <p>
              Most encryption protects data while it’s stored or sent. A model still has to read
              your prompt to answer it, and on an ordinary server, anyone with enough access to
              the machine could read it too.
            </p>
            <p>
              A TEE fixes this with hardware. The processor and GPU encrypt the memory the model
              uses, so the operating system, the hypervisor and the server’s operators can’t
              read it. The hardware can also produce a signed{' '}
              <strong className="font-medium text-foreground">attestation report</strong> that proves
              what software is running and that it’s on genuine confidential hardware.
            </p>
            <List>
              <li>
                Phala’s model list is filtered to TEE chat models.
              </li>
              <li>
                Before relaying a request, the server checks that the model you picked is still in
                that list.
              </li>
            </List>
          </>
        ),
      },
      {
        id: 'verified-routing',
        label: 'Provider routing',
        title: 'Provider routing',
        icon: Route01Icon,
        body: (
          <>
            <p>
              Tacendo sends chats only through Phala, whose gateway is the one your browser
              attests and encrypts to. Requests ask for verified routing, so the gateway forwards
              them only to confidential model servers that pass its checks inside its TEE.
            </p>
            <p>
              If Phala reports that it can’t verify the server for the model you picked, you won’t get a
              reply. Instead you’ll see this message: “We couldn’t verify the selected model’s
              confidential server.” You can then retry or choose another model.
            </p>
            <Note>
              Your browser checks that each reply’s signed receipt records a verified, required
              confidential upstream. It doesn’t fetch and audit that upstream’s own attestation
              evidence; it relies on the gateway’s check, recorded in the receipt.
            </Note>
          </>
        ),
      },
      {
        id: 'decisions',
        label: 'Decision models',
        title: 'Decision models are protected differently',
        icon: SplitIcon,
        body: (
          <>
            <p>
              The Decide page uses decision models, which answer one typed question (yes or no,
              pick one, or rate on a scale) with probabilities instead of writing a reply. They run
              on Phala in a TEE, like the chat models, but they’re reached through a different
              endpoint that this app doesn’t encrypt to.
            </p>
            <List>
              <li>Your browser sends the question, its options and any details to our server over HTTPS. Our server can read them, then passes them to Phala’s gateway over HTTPS.</li>
              <li>We don’t intentionally log or store questions or answers, and decisions aren’t saved to your chat history. Only token counts are recorded, for billing.</li>
              <li>Each decision is checked against your session and paid from your credit, like a chat reply. There are no free decisions without a wallet.</li>
            </List>
            <Note>
              If you need a question protected end to end, ask it in chat instead, where it’s
              encrypted for Phala’s gateway before it leaves your browser.
            </Note>
          </>
        ),
      },
    ],
  },
  {
    label: 'Your data',
    sections: [
      {
        id: 'chat-history',
        label: 'Chat history',
        title: 'Your chat history',
        icon: LockedIcon,
        body: (
          <>
            <p>
              By default, your chats are saved only in this browser. You can turn on sync to
              open new chats on your other devices; synced chats are encrypted in your browser
              first, and our database only stores ciphertext it can’t read.
            </p>
            <List>
              <li><strong className="font-medium text-foreground">On this device:</strong> chats are stored in your browser, encrypted with a key your browser creates and keeps next to them. That keeps readable text out of the stored files, but it doesn’t protect against someone with access to your device or browser profile. They stay after you sign out, don’t appear on other devices, and are deleted if you clear this site’s data. Some browsers, like Safari, may delete them after a week without a visit.</li>
              <li><strong className="font-medium text-foreground">Synced:</strong> turning on sync creates a <strong className="font-medium text-foreground">passkey</strong> for your chats. Your browser asks it for a secret (through the WebAuthn PRF extension) that never leaves your device. It’s separate from your wallet and isn’t used to sign in. Only chats you start after turning on sync, while it’s unlocked, are synced; chats already on this device stay there unless you choose <strong className="font-medium text-foreground">Sync chat</strong> from a chat’s menu, which encrypts it the same way and moves it into your synced chats. <strong className="font-medium text-foreground">Unsync chat</strong> does the reverse: it saves the chat on this device and deletes the synced copy, so it’s removed from your other devices and our backend. To keep a new chat off your other devices, check <strong className="font-medium text-foreground">Keep this chat on this device only</strong> before sending its first message.</li>
              <li>For synced chats, your browser creates a random key for your history and a separate key for each chat. Messages and titles are encrypted with AES-256-GCM, and each one is tied to your account, its chat and its position, so it can’t be moved or swapped without failing to decrypt.</li>
              <li><strong className="font-medium text-foreground">Attachments:</strong> images and text files you attach are saved with their chat and encrypted the same way as its messages, on this device or synced. Synced attachments are stored as encrypted files; our backend can see their sizes but not their contents. Images are resized and re-encoded in your browser before they’re sent or saved, which removes metadata such as location.</li>
              <li>Your synced history key is stored locked with each of your passkeys and, separately, with a <strong className="font-medium text-foreground">recovery key</strong> shown once during setup. Signing in with your wallet alone can’t unlock synced chats.</li>
              <li>Your passkey provider (such as iCloud Keychain, Google Password Manager or a password manager) syncs it to your other devices. On a device without it, unlock with your recovery key and add a passkey there, or continue with that device’s chats only.</li>
              <li>If you lose access to all your passkeys and your recovery key, we can’t recover your synced chats.</li>
              <li>Once you unlock, this browser remembers your synced history key so reloading doesn’t ask for your passkey again. It’s kept in your browser’s storage in a form the site can use but can’t read out, much like the key for chats on this device, so anyone with access to this browser profile can open your synced chats until you lock them. Locking or signing out removes it. Decrypted synced chats are kept in memory only.</li>
              <li>The model needs context, so each message you send includes the conversation so far, including its attachments, encrypted for Phala’s gateway. The server relays it, streams back the encrypted reply and keeps nothing. The saved copy is separate.</li>
            </List>
          </>
        ),
      },
      {
        id: 'logging',
        label: 'Logging',
        title: 'Logging',
        icon: FileSearchIcon,
        body: (
          <>
            <p>
              The app doesn’t intentionally log your prompts, the replies or your sign-in token.
            </p>
            <List>
              <li>Our server only handles your messages and replies as ciphertext, so there’s no readable content for it to log.</li>
              <li>You only see short, general error messages. We never pass on the provider’s raw error text.</li>
              <li>Our hosting provider and Phala may keep their own records, such as IP addresses and request times, under their own policies.</li>
            </List>
          </>
        ),
      },
      {
        id: 'account',
        label: 'Your account',
        title: 'Your account',
        icon: Wallet01Icon,
        body: (
          <>
            <p>
              You sign in with a Solana wallet you already have, through our authentication service. We don’t create
              wallets for you or ask for an email address. Your chat passkey only
              unlocks your chats in your browser; it isn’t used to sign in.
            </p>
            <p>Your account record only holds what we need to confirm it’s you:</p>
            <List>
              <li>Your wallet address and authentication identifier</li>
              <li>Whether your account is active</li>
              <li>When the record was last updated</li>
            </List>
            <p>
              Your encrypted chats are linked to your account, and only your account can read
              or change them. For every message, the server checks
              that your sign-in token is valid and that your account is active. If either check
              fails, nothing is sent to Phala.
            </p>
          </>
        ),
      },
    ],
  },
  {
    label: 'Trust',
    sections: [
      {
        id: 'who-you-trust',
        label: 'Who you’re trusting',
        title: 'Who you’re trusting',
        icon: UserIcon,
        body: (
          <>
            <p>
              No system can remove trust entirely. What we can do is be clear about who is
              involved and what each of them can see:
            </p>
            <dl className="divide-y divide-border/60 rounded-xl border border-border/80">
              {TRUSTED_PARTIES.map(party => (
                <div key={party.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                  <dt className="font-medium text-foreground">{party.name}</dt>
                  <dd className="text-muted-foreground">{party.role}</dd>
                </div>
              ))}
            </dl>
            <p>
              Our <Link to="/privacy" hash="providers" className="text-link underline decoration-link-underline underline-offset-4">Privacy policy</Link> lists
              the providers involved and the information they handle.
            </p>
          </>
        ),
      },
      {
        id: 'verify',
        label: 'Verify it yourself',
        title: 'Verify it yourself',
        icon: CheckmarkBadge01Icon,
        body: (
          <>
            <p>You don’t have to take our word for some of this. You can check it in your browser:</p>
            <List>
              <li>Open your browser’s developer tools and go to the Network tab. When you chat, you should see a request to Phala’s <Code>/aci/attestation</Code> endpoint, then requests to <Code>/api/chat</Code> whose messages are long hexadecimal ciphertext, and a request to <Code>/api/receipts</Code> after each reply. Synced chat titles, messages and attachments are sent to our database service as encrypted data; account and billing metadata remain readable.</li>
              <li>Look under Application → Storage. Device-only history and its local encryption key are stored in your browser, with chat content encrypted. While synced chats are unlocked, their history key is stored there too, as a key that can’t be exported. Decrypted synced chats are held in memory.</li>
              <li>Lock your chats from the sidebar and confirm the conversation disappears, and stays locked after a reload, until you unlock again.</li>
            </List>
          </>
        ),
      },
    ],
  },
]

export const docsSections = docsGroups.flatMap(group => group.sections)
