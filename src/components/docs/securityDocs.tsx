import type { ReactNode } from 'react'
import type { IconSvgElement } from '@hugeicons/react'
import {
  Alert02Icon,
  ArrowDataTransferHorizontalIcon,
  CheckmarkBadge01Icon,
  Chip02Icon,
  FileSearchIcon,
  NoteRemoveIcon,
  Route01Icon,
  Shield01Icon,
  UserIcon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'

export type DocsSection = {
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

// Keep every claim here in sync with the code it describes: src/server/chat.server.ts,
// src/server/auth.server.ts, src/components/chat/workspace.tsx and convex/schema.ts.
// Do not describe the app as end-to-end encrypted or as verifying attestation itself.

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-zinc-600">{children}</ul>
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-white/7 px-1.5 py-0.5 text-[0.875em] text-zinc-200">{children}</code>
}

function Note({ children }: { children: ReactNode }) {
  return (
    <aside className="rounded-xl border border-[#b39dff]/20 bg-[#b39dff]/5 px-4 py-3 text-zinc-300">
      {children}
    </aside>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-[#c4b5fd] underline underline-offset-3 hover:text-white">
      {children}
    </a>
  )
}

const REQUEST_PATH = [
  { name: 'Your browser', detail: 'Conversation held in memory' },
  { name: 'Private AI server', detail: 'Checks sign-in, forwards request' },
  { name: 'Phala gateway', detail: 'Routes to a verified server' },
  { name: 'Model in a TEE', detail: 'Runs in isolated hardware' },
]

function RequestPath() {
  return (
    <figure className="space-y-3">
      <ol className="grid gap-2 sm:grid-cols-4">
        {REQUEST_PATH.map((step, index) => (
          <li key={step.name} className="relative rounded-xl border border-white/8 bg-white/3 px-3 py-3">
            <span className="block text-xs text-zinc-500">Step {index + 1}</span>
            <span className="block text-sm font-medium text-zinc-100">{step.name}</span>
            <span className="mt-1 block text-xs leading-5 text-zinc-400">{step.detail}</span>
          </li>
        ))}
      </ol>
      <figcaption className="text-xs text-zinc-500">
        Each hop uses HTTPS (TLS). Each hop also decrypts what it receives, so the TEE is the
        only step that keeps your messages hidden from the people running it.
      </figcaption>
    </figure>
  )
}

const TRUSTED_PARTIES = [
  {
    name: 'Phala and the hardware vendors',
    role: 'They run the confidential servers, and the hardware makers provide the isolation and attestation that the models rely on.',
  },
  {
    name: 'Private AI (us)',
    role: 'Our server sees each message while it forwards it. You are trusting that we run the code this page describes.',
  },
  {
    name: 'Our hosting provider',
    role: 'Runs our server and may record request details such as IP addresses and timing.',
  },
  {
    name: 'Privy and Convex',
    role: 'Handle sign-in and store your account record. They never receive what you write in chats.',
  },
]

export const docsGroups: DocsGroup[] = [
  {
    label: 'Overview',
    sections: [
      {
        id: 'at-a-glance',
        label: 'At a glance',
        title: 'How Private AI protects your chats',
        icon: Shield01Icon,
        body: (
          <>
            <p>
              Private AI runs open-weight models on{' '}
              <strong className="font-medium text-zinc-100">confidential computing hardware</strong>{' '}
              through Phala. Models run inside trusted execution environments (TEEs). These are
              areas of the processor whose memory is encrypted, which keeps it hidden from the
              machine’s operating system and from the people who run the servers.
            </p>
            <List>
              <li>Every connection between your browser, our server and Phala uses HTTPS.</li>
              <li>You can only choose models that Phala lists as running in a TEE.</li>
              <li>We don’t store your conversations. They stay in your browser tab until you refresh or start a new chat.</li>
              <li>We don’t intentionally log what you write or what the model replies.</li>
              <li>You sign in with a Solana wallet. We don’t ask for an email address, name or password.</li>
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
                <strong className="font-medium text-zinc-100">It is not end-to-end encrypted.</strong>{' '}
                Our server decrypts each request so it can check your sign-in and forward the
                message to Phala. While it does this, the message exists in the server’s memory
                in readable form.
              </li>
              <li>
                <strong className="font-medium text-zinc-100">Your browser doesn’t check attestation.</strong>{' '}
                We ask Phala to use only verified confidential servers. The app doesn’t yet
                show you the hardware’s evidence or check it for you.
              </li>
              <li>
                <strong className="font-medium text-zinc-100">We don’t set other companies’ policies.</strong>{' '}
                Phala’s data retention and our hosting provider’s logging are covered by their
                own terms.
              </li>
              <li>
                <strong className="font-medium text-zinc-100">TEEs are strong, but they have had flaws.</strong>{' '}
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
              Your messages make two network hops, and both use TLS. That’s the same encryption
              behind the padlock in your browser’s address bar.
            </p>
            <List>
              <li>
                <strong className="font-medium text-zinc-100">Browser to Private AI:</strong> your
                conversation and a short-lived sign-in token go to <Code>/api/chat</Code>. The
                server checks the token on every request.
              </li>
              <li>
                <strong className="font-medium text-zinc-100">Private AI to Phala:</strong> the
                server forwards the conversation to <Code>inference.phala.com</Code> using an
                API key that stays on the server. Your browser never receives it.
              </li>
              <li>
                Chat responses include <Code>Cache-Control: no-store</Code>, which tells browsers
                and proxies not to keep a copy.
              </li>
            </List>
            <Note>
              TLS protects your messages from anyone watching the network, but whoever
              receives them can read them. That’s why the model runs in a TEE.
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
              <strong className="font-medium text-zinc-100">attestation report</strong> that proves
              what software is running and that it’s on genuine confidential hardware.
            </p>
            <List>
              <li>
                The model list is loaded from Phala’s catalog with <Code>tee=true</Code>. The server
                then filters it again so only TEE models are shown.
              </li>
              <li>
                Before sending a request, the server checks that the model you picked is still in
                that list.
              </li>
            </List>
          </>
        ),
      },
      {
        id: 'verified-routing',
        label: 'Verified routing',
        title: 'Verified routing',
        icon: Route01Icon,
        body: (
          <>
            <p>
              Every chat request asks Phala for <Code>aci_verified</Code> routing. This asks
              Phala to send your request only to confidential servers that pass its checks.
            </p>
            <p>
              If Phala can’t verify the server for the model you picked, you won’t get a reply.
              Instead you’ll see this message: “Phala could not verify the selected model’s
              confidential server.” You can then retry or choose another model.
            </p>
            <Note>
              Phala runs this check, not your browser. Phala publishes attestation reports and
              receipts for each response, but Private AI doesn’t show them yet.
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
        icon: NoteRemoveIcon,
        body: (
          <>
            <p>
              Conversations only exist in your browser tab’s memory. They aren’t saved to a
              database, your browser’s storage or the page address.
            </p>
            <List>
              <li>Refreshing the page, leaving the chat or choosing <strong className="font-medium text-zinc-100">New chat</strong> clears the conversation.</li>
              <li>The model needs context, so each message you send includes the conversation so far. The server passes it to Phala, streams back the reply and keeps nothing.</li>
              <li>Because nothing is stored, we can’t restore a conversation you’ve lost.</li>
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
              <li>We turn off the AI SDK’s error logging, because error details from the model provider can include parts of your request.</li>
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
              You sign in with a Solana wallet you already have, through Privy. We don’t create
              wallets for you or ask for an email address or password.
            </p>
            <p>Your account record only holds what we need to confirm it’s you:</p>
            <List>
              <li>Your wallet address and Privy user ID</li>
              <li>Whether your account is active</li>
              <li>When the record was last updated</li>
            </List>
            <p>
              Your chats aren’t stored with your account. For every message, the server checks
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
            <dl className="divide-y divide-white/6 rounded-xl border border-white/8">
              {TRUSTED_PARTIES.map(party => (
                <div key={party.name} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                  <dt className="font-medium text-zinc-100">{party.name}</dt>
                  <dd className="text-zinc-400">{party.role}</dd>
                </div>
              ))}
            </dl>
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
              <li>Open your browser’s developer tools and go to the Network tab. When you chat, you should only see requests to <Code>/api/chat</Code>.</li>
              <li>Look under Application → Storage. You won’t find your conversation there.</li>
              <li>Refresh the page during a chat and confirm the conversation is gone.</li>
            </List>
            <p>To learn how the confidential servers are verified, see Phala’s documentation:</p>
            <List>
              <li><ExternalLink href="https://docs.phala.com/phala-cloud/confidential-ai/overview">Phala Confidential AI overview</ExternalLink></li>
              <li><ExternalLink href="https://docs.phala.com/phala-cloud/confidential-ai/confidential-model/api-reference/models">Phala’s confidential model catalog</ExternalLink></li>
            </List>
          </>
        ),
      },
    ],
  },
]

export const docsSections = docsGroups.flatMap(group => group.sections)
