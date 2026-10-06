// Keep these claims in sync with the request path in src/components/docs/securityDocs.tsx.
const STEPS = [
  { name: 'Your browser', detail: 'Holds the conversation in memory.' },
  { name: 'Tacendo server', detail: 'Checks your sign-in, forwards the request and keeps no copy.' },
  { name: 'Inference gateway', detail: 'Routes to your selected model.' },
  { name: 'Selected model', detail: 'TEE models use isolated memory. Incognito models send your prompt to the model provider.' },
]

export default function MessagePath() {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((step, index) => {
        const isTee = index === STEPS.length - 1
        return (
          <li
            key={step.name}
            className={`flex flex-col gap-1.5 rounded-2xl border p-4.5 ${isTee ? 'border-brand/35 bg-[color-mix(in_oklab,var(--color-brand)_6%,var(--color-background))]' : 'border-border bg-[color-mix(in_oklab,var(--color-foreground)_2%,var(--color-background))]'}`}
          >
            <span className={`font-mono text-xs ${isTee ? 'text-brand' : 'text-muted-foreground'}`}>
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="text-[15px] font-semibold text-foreground">{step.name}</span>
            <span className="text-[13px] leading-5 text-muted-foreground">{step.detail}</span>
          </li>
        )
      })}
    </ol>
  )
}
