// Deterministic gradient avatar derived from the wallet address, generated
// locally so no avatar service learns the address.
function hash(value: string) {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export default function WalletAvatar({ address, size = 28 }: { address: string, size?: number }) {
  const h = hash(address)
  const hueA = h % 360
  const hueB = (hueA + 40 + ((h >>> 9) % 120)) % 360
  const angle = (h >>> 17) % 360
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full ring-1 ring-foreground/15"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(${angle}deg, hsl(${hueA} 70% 60%), hsl(${hueB} 65% 45%))`,
      }}
    />
  )
}

export function shortAddress(address: string) {
  return address.length > 10 ? `${address.slice(0, 4)}...${address.slice(-4)}` : address
}
