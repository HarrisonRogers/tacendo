import { Link } from '@tanstack/react-router'
import { LegalContact, type LegalDocument } from './legalPage'

export const termsDocument: LegalDocument = {
  title: 'Terms & conditions',
  description: 'The terms for using Tacendo, including your account, AI responses, and prepaid credits.',
  sections: [
    {
      id: 'about', title: 'About these terms',
      body: <>
        <p>In these terms, “we”, “us”, and “our” refer to Tacendo. Questions or complaints can be sent to <LegalContact />.</p>
        <p>These terms apply when you use Tacendo. Read our <Link to="/privacy">Privacy policy</Link> for how we handle personal information and the payment and refund terms below before buying credits.</p>
      </>,
    },
    {
      id: 'account', title: 'Your account',
      body: <>
        <p>You must be legally able to enter into this agreement and, if using Tacendo for an organisation, have authority to act for it. Tacendo is not directed at children.</p>
        <p>Sign-in uses an existing Solana wallet: you sign a sign-in message with it, connected directly or through WalletConnect. Protect your wallet, device, passkeys, and recovery key. Do not share access or use another person’s account without permission. We never need your wallet seed phrase or private key.</p>
        <p>Chat history saved on a device can be lost if you clear site data or lose the device. Synced history requires a working passkey or recovery key; we cannot decrypt it for you if you lose both.</p>
      </>,
    },
    {
      id: 'acceptable-use', title: 'Acceptable use',
      body: <>
        <p>Use Tacendo lawfully and respect other people’s rights. You must not:</p>
        <ul>
          <li>Upload content you are not authorised to share, including personal information or copyrighted material.</li>
          <li>Use the service for fraud, exploitation, unlawful harassment, or illegal content, including child sexual abuse material.</li>
          <li>Attack the service, bypass authentication or billing, interfere with other users, or extract their data.</li>
          <li>Use AI responses to make consequential decisions about people without appropriate human review and a lawful basis.</li>
        </ul>
        <p>Relevant model and provider restrictions also apply. Contact us if you need clarification about a proposed use.</p>
      </>,
    },
    {
      id: 'ai-responses', title: 'AI responses',
      body: <>
        <p>You are interacting with AI. Responses can be inaccurate, incomplete, biased, or unsuitable, even when they sound confident. Check important information before relying on it or sharing it.</p>
        <p>Tacendo does not provide professional medical, legal, financial, or other regulated advice. Get appropriate qualified advice for decisions that affect health, rights, finances, or safety.</p>
        <p>We do not guarantee that responses are unique, copyrightable, or free of third-party rights. You remain responsible for how you use them.</p>
      </>,
    },
    {
      id: 'content-and-privacy', title: 'Content & privacy',
      body: <>
        <p>You retain any rights you already have in your inputs. You permit us and the providers involved in your request to process that content as needed to operate the service and generate a response, as described in the Privacy policy.</p>
        <p>Stored chat history is encrypted in your browser. Messages and attachments sent for inference are encrypted in your browser to Phala’s attested confidential gateway, pass through our server as ciphertext, and are decrypted inside that gateway’s trusted execution environment to generate a reply. Our server can see request metadata such as the selected model, request size and token usage, but not their content.</p>
        <p>Incognito models run outside a trusted execution environment and send the conversation and attachments to an upstream model provider. Review the model’s privacy label before sending sensitive information. Our <Link to="/docs">Security docs</Link> explain these limits.</p>
      </>,
    },
    {
      id: 'credits', title: 'Credits & payments',
      body: <>
        <p>Tacendo uses prepaid USD-denominated usage credits rather than a recurring subscription. Model prices are shown in the selector and can change for future requests. Charges depend on input and output tokens, including conversation context and generated reasoning where applicable.</p>
        <p>The payment screen shows the accepted asset and network. The current mainnet flow credits $1 per accepted USDC or USDT unit, with a $1 minimum and $1,000 maximum per top-up. Your wallet charges a separate network fee in SOL. Check the asset, network, amount, and destination before approving; stablecoin market values can differ from their intended dollar value. Testnet transfers are for testing and are not real-money purchases.</p>
        <p>Credits are linked to your account, are not transferable through the app, and do not currently expire automatically. They pay for Tacendo usage and are not a bank account or investment.</p>
        <p>Before inference, we reserve credit for the request. When reported usage is available, the charge replaces the reservation and unused reserved credit is released. The price recorded at the start of the request applies to that request. Inputs can include earlier messages and attachments; outputs can include reasoning.</p>
        <p>Stopped or interrupted replies, or replies with missing usage reports, can be charged using an estimate. A server failure that leaves a request unsettled for more than ten minutes currently results in the full reservation being charged. A failure before output is generated normally releases the reservation when handled by the server. Contact us to dispute an incorrect charge; these technical fallbacks do not remove your legal rights.</p>
        <p>Credit is added after a qualifying transfer is verified. If a transfer was sent but not registered, use the payment screen’s retry action rather than paying again. Confirmed blockchain transfers cannot be cancelled, and transfers using unsupported assets or networks may not be recoverable.</p>
      </>,
    },
    {
      id: 'refunds', title: 'Refunds & billing problems',
      body: <>
        <p>For missing credit, incorrect charges, accidental payments, or a refund request for unused credits, contact <LegalContact /> with the transaction signature, wallet address, network, asset, approximate time, and a description of the problem. Do not send private keys, seed phrases, or chat content.</p>
        <p>Refunds and corrections are handled through support; there is no automatic refund or cash-out function. We assess requests on their circumstances and applicable consumer law. A change of mind does not by itself create a statutory refund entitlement, but you can ask us to review your request.</p>
        <p>Any agreed refund method and amount will be confirmed with you after account and transaction verification. A refund is a separate payment, not a reversal of the original blockchain record.</p>
        <p>We do not apply a blanket “no refunds” rule to statutory remedies. An AI accuracy notice, a billing estimate, or blockchain irreversibility does not remove mandatory consumer protections.</p>
      </>,
    },
    {
      id: 'availability', title: 'Availability & suspension',
      body: <>
        <p>Models and features can change or become unavailable, and providers may reject requests. We may restrict access where reasonably necessary to address misuse, security risks, or legal obligations. Contact us if you believe a restriction was made in error.</p>
        <p>You can stop using Tacendo at any time. For account closure, privacy requests, or questions about unused credits, contact <LegalContact />. Signing out does not delete your account or saved chats.</p>
      </>,
    },
    {
      id: 'consumer-rights', title: 'Your legal rights',
      body: <>
        <p>Nothing in these terms excludes, restricts, or modifies rights or remedies that cannot lawfully be excluded.</p>
        <p>Subject to those rights, we do not promise uninterrupted availability or that every AI response will meet your needs. Responsibility for a loss depends on the circumstances and applicable law; these terms do not impose a blanket waiver of our legal obligations.</p>
        <p>Contact <LegalContact /> first so we can try to resolve a concern.</p>
      </>,
    },
    {
      id: 'changes', title: 'Changes to these terms',
      body: <p>We will update the date on this page when the terms change and give reasonable notice of material changes through the service. Where the law requires agreement to a change, we will seek it. Changes do not remove rights relating to earlier purchases or disputes.</p>,
    },
  ],
}

export const privacyDocument: LegalDocument = {
  title: 'Privacy policy',
  description: 'What Tacendo collects, where your messages go, and how to ask about your information.',
  sections: [
    {
      id: 'responsible-business', title: 'About this policy',
      body: <>
        <p>This policy explains how Tacendo handles your information. For privacy questions or requests, contact <LegalContact />.</p>
        <p>This policy covers Tacendo. Wallet applications and providers may also handle information under their own policies.</p>
      </>,
    },
    {
      id: 'information', title: 'Information we handle',
      body: <ul>
        <li><strong>Account information:</strong> your Solana wallet address, session and sign-in records (session expiry times and used sign-in nonces), account status, update times, and chosen default model. Wallet sign-in does not ask for your name or email address.</li>
        <li><strong>Inference content:</strong> the conversation context, prompts, attachments, and replies needed to respond to a request. These pass through our server encrypted, and are readable only inside the inference provider’s trusted execution environments.</li>
        <li><strong>Saved history:</strong> device history is stored in your browser. If you enable sync, Convex stores encrypted titles, messages, attachments, and wrapped keys. Account ownership, identifiers, timestamps, record order, and ciphertext sizes remain visible.</li>
        <li><strong>Sync credentials:</strong> passkey credential identifiers and encrypted key material used to unlock synced chats. We do not receive a plaintext recovery key or your device’s biometric data.</li>
        <li><strong>Free messages:</strong> if you chat before signing in, we count your free messages each day against a keyed hash of your IP address that changes daily, and record what those messages cost. We don’t store the IP address itself, and these records are deleted within two days. Chats you have before signing in are saved in your browser and move to your account’s device history when you sign in on that device.</li>
        <li><strong>Payments and usage:</strong> wallet addresses, transaction signatures, network, asset, payment status, amounts, balances, model identifiers, token counts, costs, and billing timestamps. Billing records do not contain prompts or replies.</li>
        <li><strong>Usage and error information:</strong> pages visited (with chat identifiers, search terms, and link fragments removed), browser and device type, approximate location derived from your connection, errors and their stack traces, feature flags shown to you, and your Tacendo account identifier once signed in. This does not include prompts, replies, attachments, or your wallet address. Session recording and automatic click capture are not used.</li>
        <li><strong>Connection and support information:</strong> our infrastructure and providers receive technical information such as IP addresses and request metadata. If you email us or use the support form, we receive your email address and what you choose to send. Bug reports contain only what you type into the report.</li>
      </ul>,
    },
    {
      id: 'purposes', title: 'Why we use it',
      body: <>
        <p>We use this information to authenticate your account, generate replies, save and sync history when requested, remember preferences, verify payments, meter usage, resolve support requests, protect the service, and meet legal obligations.</p>
        <p>Providing content is voluntary. A wallet and the required account information are needed for sign-in; a prompt or attachment is needed for inference; sync is optional; and payment information is needed to add credit. Without the relevant information we cannot provide that feature.</p>
        <p>Account details come from you and your wallet, payment verification uses public Solana transaction data, and token usage comes from the inference provider or our billing estimates. Do not include someone else’s personal information unless you are authorised to share it.</p>
      </>,
    },
    {
      id: 'providers', title: 'Who receives information',
      body: <>
        <ul>
          <li><strong>Reown (WalletConnect):</strong> when you connect a wallet through WalletConnect, Reown’s relay carries the connection between this site and your wallet app, and receives your wallet address and related technical information. See <a href="https://reown.com/privacy-policy">Reown’s Privacy policy</a>.</li>
          <li><strong>Convex:</strong> account, billing, free-message counts, preferences, sync credentials, encrypted history, and associated metadata. See <a href="https://www.convex.dev/legal/privacy">Convex’s Privacy policy</a>.</li>
          <li><strong>Phala or NEAR AI:</strong> the configured provider receives the conversation context and attachments to generate replies. With NEAR AI Incognito models, the upstream model provider also receives that content and runs inference outside a TEE. See our <Link to="/docs" hash="in-use">inference documentation</Link> and <a href="https://near.ai/privacy-policy">NEAR AI’s Privacy policy</a>.</li>
          <li><strong>PostHog:</strong> the usage and error information described above, used for product analytics, feature flags, experiments, and error tracking. If your browser sends a Do Not Track signal, it is not collected. See <a href="https://posthog.com/privacy">PostHog’s Privacy policy</a>.</li>
          <li><strong>Vercel:</strong> hosts the site and receives page-view analytics (pages visited with chat identifiers and search terms removed, referrer, and browser and device type) without cookies. See <a href="https://vercel.com/legal/privacy-policy">Vercel’s Privacy policy</a>.</li>
          <li><strong>Resend:</strong> delivers support form messages and bug reports to our inbox, including your email address when you give one. See <a href="https://resend.com/legal/privacy-policy">Resend’s Privacy policy</a>.</li>
          <li><strong>Cloudflare:</strong> routes email sent to our support address. See <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s Privacy policy</a>.</li>
          <li><strong>Hosting and network services:</strong> the systems serving Tacendo and verifying blockchain transfers handle requests and technical metadata.</li>
          <li><strong>The public Solana network:</strong> transfers are public, including wallet addresses, transaction signatures, assets, and amounts. Public transaction history cannot be erased by Tacendo.</li>
        </ul>
        <p>We may also disclose information where legally required or lawfully necessary to protect people, investigate misuse, or establish or defend legal claims. We do not sell personal information or use chat content for advertising. Tacendo does not run its own model-training pipeline.</p>
        <p>Provider processing, retention, and training restrictions depend on the applicable service agreements and model. Encryption of saved history does not set an inference provider’s policies.</p>
      </>,
    },
    {
      id: 'overseas', title: 'Processing locations',
      body: <>
        <p>Providers and infrastructure may process information in different countries. The location and recipients can depend on the deployment and selected model. An Incognito model may introduce a separate upstream provider.</p>
        <p>Contact <LegalContact /> to ask about the providers and locations relevant to your use before sharing sensitive information.</p>
      </>,
    },
    {
      id: 'security', title: 'Encryption & its limits',
      body: <>
        <p>Saved titles, messages, and attachments are encrypted in your browser. Synced history is uploaded as ciphertext. Device-only history keeps its encryption key in the same browser profile, so it does not protect against someone with access to that device.</p>
        <p>Inference uses HTTPS, and messages are additionally encrypted in your browser to a key your browser verifies against the gateway’s hardware attestation. Our server relays them without being able to read them; the provider’s gateway and model decrypt them inside trusted execution environments to respond. Your browser also checks each reply’s signed receipt.</p>
        <p>The app does not intentionally log prompts or replies and chat responses use no-store caching. Hosting and provider logging must also be considered. No system can guarantee absolute security. See <Link to="/docs">Security docs</Link> for details.</p>
        <p>A prompt entered on the home page is currently carried to the chat page in its URL until the workspace handles it. It may appear in browser history or infrastructure request records. For sensitive content, open the chat workspace first and enter your message there.</p>
      </>,
    },
    {
      id: 'retention', title: 'Retention & deletion',
      body: <>
        <ul>
          <li>Device chats remain until you delete them, clear this site’s browser storage, or the browser removes its data. Signing out does not erase them.</li>
          <li>Synced chats remain until deleted. Deleting a synced chat removes it from the list and schedules deletion of its encrypted messages and attachments.</li>
          <li>Closed per-request billing usage records are scheduled for deletion after 90 days. Account, payment, and balance records currently have no automatic expiry.</li>
          <li>Provider logs and backups can have separate retention periods. Chat deletion does not remove public blockchain transactions or guarantee immediate removal from provider backups.</li>
        </ul>
        <p>We must not retain personal information longer than necessary for a lawful purpose. Account closure and requests to delete retained records are handled through <LegalContact />, subject to identity verification and any lawful retention requirements. We cannot recover or read synced content without your keys.</p>
      </>,
    },
    {
      id: 'rights', title: 'Your rights & complaints',
      body: <>
        <p>You can request access to personal information we hold about you, ask for corrections, or ask us to delete information or close your account. Requests are assessed against applicable obligations and any lawful retention requirements.</p>
        <p>Email <LegalContact /> with your request and enough information to identify the account. We may ask you to demonstrate control of the wallet. Never send a seed phrase, private key, recovery key, or sensitive chat content for verification.</p>
        <p>We will respond to access and correction requests as soon as reasonably practicable and within any applicable statutory timeframe. If we cannot grant a request, we will explain the reason and available complaint options.</p>
      </>,
    },
    {
      id: 'browser-storage', title: 'Storage on your device',
      body: <>
        <p>Your browser stores encrypted device history and its local encryption key, theme preferences, and pending-payment information needed to retry registration. These remain until cleared or no longer needed. A sidebar preference cookie lasts seven days, renewed when changed. It also stores your sign-in session tokens, the wallet connector stores which wallet you connected and its WalletConnect session, and PostHog stores a random identifier and its feature flag values.</p>
        <p>You can delete chats, change preferences, and clear or block site data in your browser. Clearing data can permanently remove device-only chats and keys; it does not delete synced chats or public blockchain records. Blocking storage may prevent sign-in, history, or payment recovery from working.</p>
        <p>The app does not use advertising trackers. It uses PostHog and Vercel for analytics and error tracking as described above. Third-party providers may use their own technologies. Where applicable law requires consent for optional technologies, it must be obtained before use; reading this policy is not consent to tracking.</p>
      </>,
    },
    {
      id: 'policy-updates', title: 'Policy updates',
      body: <>
        <p>Tacendo is not directed at children; contact us if you believe a child’s personal information has been provided inappropriately.</p>
        <p>We update the date on this page when the policy changes and give notice of material changes through the service. A new policy does not authorise an incompatible new use of previously collected information.</p>
      </>,
    },
  ],
}
