// Svix webhook signature verification (used by Privy), per
// https://docs.svix.com/receiving/verifying-payloads/how-manual

const TOLERANCE_SECONDS = 5 * 60;

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function verifySvixSignature(args: {
  secret: string;
  id: string;
  timestamp: string;
  signatureHeader: string;
  body: string;
}) {
  const timestamp = Number(args.timestamp);
  if (!Number.isInteger(timestamp)) return false;
  // Reject stale or future-dated deliveries to limit replays.
  if (Math.abs(Date.now() / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

  let key: CryptoKey;
  try {
    const secret = args.secret.startsWith("whsec_")
      ? args.secret.slice("whsec_".length)
      : args.secret;
    key = await crypto.subtle.importKey(
      "raw",
      base64ToBytes(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return false;
  }

  const signedContent = new TextEncoder().encode(
    `${args.id}.${args.timestamp}.${args.body}`,
  );
  // The header may carry several space-separated "v1,<base64>" signatures.
  for (const entry of args.signatureHeader.split(" ")) {
    const [version, signature] = entry.split(",", 2);
    if (version !== "v1" || !signature) continue;
    let signatureBytes: Uint8Array<ArrayBuffer>;
    try {
      signatureBytes = base64ToBytes(signature);
    } catch {
      continue;
    }
    // crypto.subtle.verify compares in constant time.
    if (await crypto.subtle.verify("HMAC", key, signatureBytes, signedContent)) {
      return true;
    }
  }
  return false;
}
