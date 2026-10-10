import { ed25519 } from "@noble/curves/ed25519.js";
import { base58, base64, base64urlnopad } from "@scure/base";
import { ConvexError } from "convex/values";

// Sign-In With Solana. The server writes the exact message the wallet signs,
// and an HMAC-signed challenge carries its fields back, so issuing a
// challenge needs no database write. The nonce is recorded as used only after
// a valid signature (see completeSignIn in ../mutations/signIn.ts).

// Convex Auth provider ID, also authAccounts.provider for wallet accounts.
export const SOLANA_PROVIDER = "solana";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const CHALLENGE_VERSION = 1;

type ChallengeFields = {
  address: string;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
};

export type VerifiedSignIn = {
  address: string;
  nonce: string;
  expiresAt: number;
};

const invalid = () => new ConvexError("Sign-in failed. Please try again.");

// Base58 address of a 32-byte Ed25519 public key, or null.
export function solanaPublicKey(address: string) {
  try {
    const bytes = base58.decode(address);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

// The app's origin, which wallets compare with the page asking for the
// signature. Set SITE_URL on Convex (e.g. https://tacendo.app).
function siteUrl() {
  const value = process.env.SITE_URL?.trim();
  if (!value) throw new Error("SITE_URL must be set on Convex.");
  return new URL(value);
}

async function hmacKey() {
  const secret = process.env.AUTH_CHALLENGE_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_CHALLENGE_SECRET must be set on Convex (32+ characters).");
  }
  return await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

// Sign-In With Solana message format (CAIP-122). No Chain ID: wallets in test
// mode refuse messages naming mainnet, and the address is the same on both.
export function signInMessage(fields: ChallengeFields) {
  const site = siteUrl();
  return [
    `${site.host} wants you to sign in with your Solana account:`,
    fields.address,
    "",
    "Sign in to Tacendo.",
    "",
    `URI: ${site.origin}`,
    "Version: 1",
    `Nonce: ${fields.nonce}`,
    `Issued At: ${new Date(fields.issuedAt).toISOString()}`,
    `Expiration Time: ${new Date(fields.expiresAt).toISOString()}`,
  ].join("\n");
}

export async function createChallenge(address: string) {
  if (!solanaPublicKey(address)) throw new ConvexError("That isn’t a Solana wallet address.");
  const issuedAt = Date.now();
  const fields: ChallengeFields = {
    address,
    // Base58 because the format only allows letters and digits in the nonce;
    // Phantom refuses to show a message whose nonce has "-" or "_".
    nonce: base58.encode(crypto.getRandomValues(new Uint8Array(16))),
    issuedAt,
    expiresAt: issuedAt + CHALLENGE_TTL_MS,
  };
  const payload = new TextEncoder().encode(
    JSON.stringify({ v: CHALLENGE_VERSION, ...fields }),
  );
  const mac = await crypto.subtle.sign("HMAC", await hmacKey(), payload);
  return {
    message: signInMessage(fields),
    challenge: `${base64urlnopad.encode(payload)}.${base64urlnopad.encode(new Uint8Array(mac))}`,
  };
}

async function readChallenge(challenge: string): Promise<ChallengeFields> {
  const [payloadPart, macPart, extra] = challenge.split(".");
  if (!payloadPart || !macPart || extra !== undefined) throw invalid();
  let payload: Uint8Array<ArrayBuffer>;
  let mac: Uint8Array<ArrayBuffer>;
  try {
    payload = new Uint8Array(base64urlnopad.decode(payloadPart));
    mac = new Uint8Array(base64urlnopad.decode(macPart));
  } catch {
    throw invalid();
  }
  // crypto.subtle.verify compares in constant time.
  if (!(await crypto.subtle.verify("HMAC", await hmacKey(), mac, payload))) throw invalid();

  const parsed: unknown = JSON.parse(new TextDecoder().decode(payload));
  if (!parsed || typeof parsed !== "object") throw invalid();
  const { v, address, nonce, issuedAt, expiresAt } = parsed as Record<string, unknown>;
  if (
    v !== CHALLENGE_VERSION ||
    typeof address !== "string" ||
    typeof nonce !== "string" ||
    typeof issuedAt !== "number" ||
    typeof expiresAt !== "number"
  ) {
    throw invalid();
  }
  return { address, nonce, issuedAt, expiresAt };
}

// Checks credentials sent to the "solana" provider's signIn: the challenge
// this deployment issued, unexpired, for this address, and the wallet's
// Ed25519 signature over the exact message it describes.
export async function verifySignIn(
  credentials: Partial<Record<string, unknown>>,
): Promise<VerifiedSignIn> {
  const { address, challenge, signature } = credentials;
  if (
    typeof address !== "string" ||
    typeof challenge !== "string" ||
    typeof signature !== "string"
  ) {
    throw invalid();
  }
  const publicKey = solanaPublicKey(address);
  if (!publicKey) throw invalid();

  const fields = await readChallenge(challenge);
  if (fields.address !== address) throw invalid();
  if (Date.now() > fields.expiresAt) {
    throw new ConvexError("Sign-in took too long. Please try again.");
  }

  let signatureBytes: Uint8Array;
  try {
    signatureBytes = base64.decode(signature);
  } catch {
    throw invalid();
  }
  const message = new TextEncoder().encode(signInMessage(fields));
  let valid = false;
  try {
    valid = signatureBytes.length === 64 && ed25519.verify(signatureBytes, message, publicKey);
  } catch {
    valid = false;
  }
  if (!valid) throw invalid();
  return { address, nonce: fields.nonce, expiresAt: fields.expiresAt };
}
