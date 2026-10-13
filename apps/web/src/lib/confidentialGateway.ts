import type { AttestationReport, ReceiptEnvelope, WorkloadKeyset } from '@phala/aci-verifier'
import { E2EE_ALGO, E2EE_VERSION, randomHex } from './e2ee'
import { PHALA_GATEWAY_URL, RECEIPT_TOKEN_HEADER } from './confidentialChat'

// Establishes the key chat requests are encrypted to, and checks each reply's
// receipt, from this browser rather than the app's server.
//
// The attestation report comes straight from Phala's gateway (not through the
// app's server) with a fresh nonce, and is verified here with Phala's verifier:
// the TDX quote chains to Intel's root, the quote binds our nonce and the
// published keyset, and the keyset hasn't expired. The encryption key is then
// read from that keyset. A browser can't see the TLS certificate, so the
// channel itself isn't pinned to the attestation (the verifier's id-6 check);
// the field encryption is what protects content in transit.

// The verifier (with its quote checker) is large, so it's loaded on first use.
const verifier = () => import('@phala/aci-verifier')

// Re-attest at least this often, even while the keyset is valid.
const ATTESTATION_TTL_MS = 10 * 60 * 1000

export class GatewayVerificationError extends Error {
  constructor(message = 'We couldn’t verify the confidential gateway, so nothing was sent. Retry in a moment.', options?: ErrorOptions) {
    super(message, options)
    this.name = 'GatewayVerificationError'
  }
}

export type AttestedGateway = {
  // The X25519 key requests are encrypted to.
  e2eeKey: string
  keyset: WorkloadKeyset
  keysetDigest: string
  serving?: string
  // The gateway's clock minus this browser's, from the report's Date header.
  // Requests carry a timestamp the gateway checks to within five minutes.
  clockOffsetMs: number
  expiresAt: number
}

let current: Promise<AttestedGateway> | null = null
let currentExpiresAt = 0

// The verified gateway, re-attested when the last report expires or when
// `refresh` is set (e.g. after the gateway rotated its keys).
export function attestedGateway({ refresh = false } = {}): Promise<AttestedGateway> {
  if (!current || refresh || Date.now() >= currentExpiresAt) {
    const attempt = attest()
    current = attempt
    currentExpiresAt = Infinity
    attempt.then(
      gateway => { if (current === attempt) currentExpiresAt = gateway.expiresAt },
      () => { if (current === attempt) current = null },
    )
  }
  return current
}

async function attest(): Promise<AttestedGateway> {
  const nonce = randomHex(32)
  let report: AttestationReport
  let clockOffsetMs = 0
  try {
    const response = await fetch(`${PHALA_GATEWAY_URL}/aci/attestation?nonce=${nonce}`, {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error(`Attestation request failed: ${response.status}`)
    report = await response.json() as AttestationReport
    const gatewayDate = Date.parse(response.headers.get('date') ?? '')
    if (Number.isFinite(gatewayDate)) clockOffsetMs = gatewayDate - Date.now()
  } catch (error) {
    throw new GatewayVerificationError(undefined, { cause: error })
  }

  const { reportTranscript } = await verifier()
  const transcript = await reportTranscript(report, nonce)
  const passed = (id: string) => transcript.lines.some(line => line.id === id && line.status === 'pass')
  const { keyset, workloadKeysetDigest } = transcript.verification
  // No check may fail, and the hardware root, nonce binding and expiry must
  // pass rather than be skipped.
  if (!transcript.verdict.verified || !['id-1', 'id-2', 'id-3'].every(passed) || !keyset || !workloadKeysetDigest) {
    throw new GatewayVerificationError(undefined, { cause: new Error(transcript.verdict.line) })
  }
  const e2eeKey = keyset.e2ee_public_keys.find(key => key.algo === E2EE_ALGO)?.public_key
  if (!e2eeKey || !/^[0-9a-f]{64}$/i.test(e2eeKey) || !report.service_capabilities?.supported_e2ee_versions?.includes(E2EE_VERSION)) {
    throw new GatewayVerificationError(undefined, { cause: new Error('The gateway publishes no supported E2EE key.') })
  }

  const keysetExpiry = Number.isFinite(keyset.not_after) ? keyset.not_after * 1000 - clockOffsetMs : Infinity
  const serving = report.service_capabilities?.serving
  return {
    e2eeKey: e2eeKey.toLowerCase(),
    keyset,
    keysetDigest: workloadKeysetDigest,
    serving: typeof serving === 'string' ? serving : undefined,
    clockOffsetMs,
    expiresAt: Math.min(Date.now() + ATTESTATION_TTL_MS, keysetExpiry),
  }
}

export type ReceiptEvidence = {
  receiptId: string
  // Sent with the reply by the app's server; lets the receipt be fetched
  // without signing in.
  receiptToken: string | null
  // The request body with its fields decrypted, as the gateway restores and
  // hashes it.
  restoredRequest: string
  // Every byte of the response stream, as received.
  response: Uint8Array<ArrayBuffer>
}

const RECEIPT_ATTEMPTS = 4

async function fetchReceipt(receiptId: string, receiptToken: string | null, getAccessToken: () => Promise<string | null>) {
  for (let attempt = 0; attempt < RECEIPT_ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 400 * 2 ** attempt))
    const token = await getAccessToken()
    // Receipts belong to the app's API key, so the server fetches them. They
    // are signed inside the gateway's TEE, so the server can withhold one but
    // can't alter or forge it.
    const response = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}`, {
      cache: 'no-store',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(receiptToken ? { [RECEIPT_TOKEN_HEADER]: receiptToken } : {}),
      },
    })
    if (response.ok) return await response.json() as ReceiptEnvelope
    // The receipt can lag the end of the stream slightly.
    if (response.status !== 404) break
  }
  return null
}

// Checks the gateway's signed receipt for a reply: it's signed by the attested
// keyset, it records the exact request (after decryption) and response bytes
// this browser sent and received, and a verified confidential upstream served
// it. A receipt that doesn't match means the app's server, or something
// between, changed or re-encrypted the exchange.
//
// The upstream itself is trusted on the gateway's signed word (upstream-1).
// upstream-2 audits the upstream's session evidence directly, which needs a
// session record we don't fetch, and Phala publishes empty evidence for some
// upstreams (e.g. Chutes) anyway, so it would fail every reply.
const NOT_REQUIRED = new Set(['upstream-2'])

// Returns the ids of the checks that failed (no content); empty means the
// receipt checked out.
export async function verifyReceipt(evidence: ReceiptEvidence, getAccessToken: () => Promise<string | null>): Promise<string[]> {
  const envelope = await fetchReceipt(evidence.receiptId, evidence.receiptToken, getAccessToken)
  if (!envelope) return ['receipt-unavailable']
  let gateway = await attestedGateway()
  if (envelope.workload_keyset_digest !== gateway.keysetDigest) {
    gateway = await attestedGateway({ refresh: true })
  }
  const { hashBody, receiptTranscriptFromDigests } = await verifier()
  const transcript = await receiptTranscriptFromDigests(
    envelope,
    gateway.keyset,
    gateway.keysetDigest,
    { request: await hashBody(evidence.restoredRequest), response: await hashBody(evidence.response) },
    { requiresVerified: true, serving: gateway.serving },
  )
  const passed = (id: string) => transcript.lines.some(line => line.id === id && line.status === 'pass')
  const failed = transcript.lines
    .filter(line => line.status === 'fail' && !NOT_REQUIRED.has(line.id))
    .map(line => line.id)
  const missing = ['receipt-1', 'receipt-2', 'receipt-3', 'receipt-4', 'upstream-1'].filter(id => !passed(id) && !failed.includes(id))
  return [...failed, ...missing]
}
