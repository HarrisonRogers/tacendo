import { z } from 'zod'

// Decision models (System One) answer one typed question with probabilities
// instead of writing a reply. Shared by the Decide form and /api/decide
// (src/server/decide.server.ts), so both validate the same way.

export const decisionKinds = ['noul', 'choice', 'score'] as const
export type DecisionKind = typeof decisionKinds[number]

export const decisionKindLabels: Record<DecisionKind, { label: string }> = {
  noul: { label: 'Yes or no' },
  choice: { label: 'Pick one' },
  score: { label: 'Rate it' },
}

export const MAX_QUESTION_CHARS = 500
export const MAX_DETAILS_CHARS = 6000
export const MAX_OPTION_CHARS = 120
export const MAX_CHOICE_OPTIONS = 12
// The models accept 2 to 10 levels on a scale.
export const MAX_SCORE_LEVELS = 10

const optionsOf = (value: { options: string[] }) => value.options.filter(option => option.length > 0)

export const decisionForm = z.object({
  model: z.string().min(1, 'Choose a decision model.').max(200),
  question: z.string().trim()
    .min(1, 'Ask a question.')
    .max(MAX_QUESTION_CHARS, `Keep the question under ${MAX_QUESTION_CHARS} characters.`),
  details: z.string().trim()
    .max(MAX_DETAILS_CHARS, `Keep the details under ${MAX_DETAILS_CHARS.toLocaleString('en-US')} characters.`),
  kind: z.enum(decisionKinds),
  // Choice options, or score levels from lowest to highest. Blank rows are
  // ignored; yes/no questions ignore them all.
  options: z.array(z.string().trim().max(MAX_OPTION_CHARS, `Keep each option under ${MAX_OPTION_CHARS} characters.`))
    .max(MAX_CHOICE_OPTIONS),
}).superRefine((value, ctx) => {
  if (value.kind === 'noul') return
  const options = optionsOf(value)
  const noun = value.kind === 'choice' ? 'options' : 'levels'
  if (options.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: `Add at least two ${noun}.` })
  } else if (value.kind === 'score' && options.length > MAX_SCORE_LEVELS) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: `A scale can have up to ${MAX_SCORE_LEVELS} levels.` })
  } else if (new Set(options.map(option => option.toLowerCase())).size !== options.length) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: `Each of the ${noun} must be different.` })
  }
})
export type DecisionFormValues = z.input<typeof decisionForm>
export type DecisionRequest = z.infer<typeof decisionForm>

// The System One question for a validated form. The details, if any, are the
// state the question is asked about; without them, the question is.
export function systemOneBody(decision: DecisionRequest) {
  const options = optionsOf(decision)
  const question = decision.kind === 'noul'
    ? { type: 'noul', instructions: decision.question }
    : decision.kind === 'choice'
      ? { type: 'choice', instructions: decision.question, criteria: Object.fromEntries(options.map(option => [option, null])) }
      : { type: 'score', instructions: decision.question, criteria: options }
  return { model: decision.model, state: decision.details || decision.question, questions: { answer: question } }
}

const probability = z.number().min(0).max(1)

export const decisionAnswer = z.discriminatedUnion('type', [
  z.object({ type: z.literal('noul'), noul: probability }),
  z.object({
    type: z.literal('choice'),
    choice: z.string(),
    probabilities: z.record(z.string(), probability),
    confidence: probability,
  }),
  z.object({
    type: z.literal('score'),
    score: z.number(),
    legend: z.record(z.string(), z.string()),
    probabilities: z.record(z.string(), probability),
    confidence: probability,
  }),
])
export type DecisionAnswer = z.infer<typeof decisionAnswer>

// What /api/decide returns: the answer, and how long the model took.
export const decisionResponse = z.object({
  answer: decisionAnswer,
  latencyMs: z.number().nonnegative(),
})
export type DecisionResponse = z.infer<typeof decisionResponse>
