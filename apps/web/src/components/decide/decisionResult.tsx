import { ZapIcon } from 'lucide-react'
import { decisionKindLabels, type DecisionAnswer, type DecisionKind } from '../../lib/decisions'

export type DecisionEntry = {
  id: string
  question: string
  kind: DecisionKind
  modelName: string
  answer: DecisionAnswer
  // How long the model took, measured by the server.
  latencyMs: number
  // From pressing Decide to seeing the answer, measured in the browser.
  roundTripMs: number
}

const percent = (value: number) => `${Math.round(value * 100)}%`

function ProbabilityBar({ label, value, highlight }: { label: string, value: number, highlight?: boolean }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-1">
      <span className={`truncate text-sm ${highlight ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>{label}</span>
      <span className="text-right text-sm tabular-nums text-muted-foreground">{percent(value)}</span>
      <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
        <span
          className={`block h-full rounded-full ${highlight ? 'bg-brand' : 'bg-foreground/30'}`}
          style={{ width: percent(value) }}
        />
      </span>
    </li>
  )
}

function YesNo({ answer }: { answer: Extract<DecisionAnswer, { type: 'noul' }> }) {
  const yes = answer.noul >= 0.5
  return (
    <>
      <p className="font-heading text-3xl font-semibold tracking-tight text-foreground">{yes ? 'Yes' : 'No'}</p>
      <ul className="mt-4 grid gap-3">
        <ProbabilityBar label="Yes" value={answer.noul} highlight={yes} />
        <ProbabilityBar label="No" value={1 - answer.noul} highlight={!yes} />
      </ul>
    </>
  )
}

function Choice({ answer }: { answer: Extract<DecisionAnswer, { type: 'choice' }> }) {
  const options = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1])
  return (
    <>
      <p className="font-heading text-3xl font-semibold tracking-tight break-words text-foreground">{answer.choice}</p>
      <p className="mt-1 text-sm text-muted-foreground">{percent(answer.confidence)} confidence</p>
      <ul className="mt-4 grid gap-3">
        {options.map(([option, value]) => (
          <ProbabilityBar key={option} label={option} value={value} highlight={option === answer.choice} />
        ))}
      </ul>
    </>
  )
}

function Score({ answer }: { answer: Extract<DecisionAnswer, { type: 'score' }> }) {
  // Levels are keyed by their index on the scale, lowest first.
  const levels = Object.entries(answer.legend)
    .map(([index, label]) => ({ index: Number(index), label }))
    .filter(level => Number.isFinite(level.index))
    .sort((a, b) => a.index - b.index)
  const lowest = levels[0]?.index ?? 0
  const highest = levels.at(-1)?.index ?? 0
  const nearest = levels.reduce<typeof levels[number] | undefined>((best, level) =>
    !best || Math.abs(level.index - answer.score) < Math.abs(best.index - answer.score) ? level : best, undefined)
  const position = highest > lowest ? (answer.score - lowest) / (highest - lowest) : 0
  return (
    <>
      <p className="font-heading text-3xl font-semibold tracking-tight break-words text-foreground">{nearest?.label ?? answer.score.toFixed(2)}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {(answer.score - lowest + 1).toFixed(1)} on a scale of 1 to {levels.length} · {percent(answer.confidence)} confidence
      </p>
      <div className="relative mt-5 h-1.5 rounded-full bg-foreground/10" aria-hidden="true">
        <span
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-brand"
          style={{ left: `${Math.min(1, Math.max(0, position)) * 100}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground">
        <span className="truncate">{levels[0]?.label}</span>
        <span className="truncate text-right">{levels.at(-1)?.label}</span>
      </div>
      <ul className="mt-4 grid gap-3">
        {levels.map(level => (
          <ProbabilityBar
            key={level.index}
            label={level.label}
            value={answer.probabilities[String(level.index)] ?? 0}
            highlight={level === nearest}
          />
        ))}
      </ul>
    </>
  )
}

export default function DecisionResult({ entry }: { entry: DecisionEntry }) {
  return (
    <article className="rounded-2xl border border-border bg-card/40 p-5">
      <p className="text-xs font-medium text-muted-foreground/75">{decisionKindLabels[entry.kind].label}</p>
      <h3 className="mt-1 text-[15px] leading-6 break-words text-foreground/90">{entry.question}</h3>
      <div className="mt-4">
        {entry.answer.type === 'noul'
          ? <YesNo answer={entry.answer} />
          : entry.answer.type === 'choice'
            ? <Choice answer={entry.answer} />
            : <Score answer={entry.answer} />}
      </div>
      <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
          <ZapIcon className="size-3.5 text-brand" aria-hidden="true" />
          Decided in {entry.latencyMs.toLocaleString('en-US')} ms
        </span>
        <span aria-hidden="true">·</span>
        <span title="From pressing Decide to seeing the answer, including the trip to our server and back">
          {entry.roundTripMs.toLocaleString('en-US')} ms round trip
        </span>
        <span aria-hidden="true">·</span>
        <span>{entry.modelName}</span>
      </p>
    </article>
  )
}
