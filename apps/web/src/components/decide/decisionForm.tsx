import { useForm } from '@tanstack/react-form'
import { PlusIcon, XIcon } from 'lucide-react'
import {
  MAX_CHOICE_OPTIONS,
  MAX_DETAILS_CHARS,
  MAX_OPTION_CHARS,
  MAX_QUESTION_CHARS,
  MAX_SCORE_LEVELS,
  decisionForm,
  decisionKindLabels,
  decisionKinds,
  decisionResponse,
  type DecisionFormValues,
} from '../../lib/decisions'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import type { DecisionEntry } from './decisionResult'

export type DecisionModelOption = { key: string, name: string, privacy: string }

type DecisionFormProps = {
  models: DecisionModelOption[]
  getAccessToken: () => Promise<string | null>
  onDecided: (entry: DecisionEntry) => void
}

const fieldClass = 'mt-2 w-full rounded-lg border border-border bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring'
const errorClass = 'mt-2 text-sm text-red-700 dark:text-red-200'
const labelClass = 'block text-xs font-medium text-muted-foreground/75'

const optionPlaceholders = {
  choice: ['Billing', 'Shipping', 'Returns'],
  score: ['Not urgent', 'Somewhat urgent', 'Very urgent'],
}

export default function DecisionForm({ models, getAccessToken, onDecided }: DecisionFormProps) {
  const form = useForm({
    defaultValues: {
      model: models[0]?.key ?? '',
      question: '',
      details: '',
      kind: 'noul',
      options: ['', ''],
    } as DecisionFormValues,
    validators: {
      onSubmit: decisionForm,
      // A returned message keeps the values and is shown above the button.
      onSubmitAsync: async ({ value }) => {
        const token = await getAccessToken()
        if (!token) return 'Your session has expired. Sign in again.'
        const startedAt = performance.now()
        let response: Response
        try {
          response = await fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(value),
          })
        } catch {
          return 'The decision couldn’t be sent. Check your connection and retry.'
        }
        if (!response.ok) {
          return (await response.text().catch(() => '')) || 'The decision couldn’t be made. Please retry.'
        }
        const parsed = decisionResponse.safeParse(await response.json().catch(() => null))
        if (!parsed.success) return 'The answer couldn’t be read. Please retry.'
        onDecided({
          id: crypto.randomUUID(),
          question: value.question.trim(),
          kind: value.kind,
          modelName: models.find(model => model.key === value.model)?.name ?? value.model,
          answer: parsed.data.answer,
          latencyMs: parsed.data.latencyMs,
          roundTripMs: Math.round(performance.now() - startedAt),
        })
      },
    },
  })

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      noValidate
    >
      {models.length > 1 && (
        <form.Field name="model">
          {field => (
            <div className="mb-5">
              <label htmlFor={field.name} className={labelClass}>Model</label>
              <Select
                items={models.map(model => ({ value: model.key, label: model.name }))}
                value={field.state.value}
                onValueChange={value => { if (value) field.handleChange(value) }}
              >
                <SelectTrigger id={field.name} className="mt-2 h-10! w-full rounded-lg border-border bg-secondary! px-3">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="rounded-xl border border-border bg-popover!">
                  {models.map(model => (
                    <SelectItem key={model.key} value={model.key} className="rounded-lg">{model.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </form.Field>
      )}

      <form.Field name="kind">
        {field => (
          <fieldset>
            <legend className={labelClass}>Answer as</legend>
            <div role="radiogroup" className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
              {decisionKinds.map(kind => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={field.state.value === kind}
                  onClick={() => field.handleChange(kind)}
                  className="rounded-md px-2 py-2 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm"
                >
                  {decisionKindLabels[kind].label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
      </form.Field>

      <form.Field name="question">
        {field => (
          <div className="mt-5">
            <label htmlFor={field.name} className={labelClass}>Question</label>
            <input
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="Is this customer asking for a refund?"
              maxLength={MAX_QUESTION_CHARS}
              autoComplete="off"
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} h-10`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>

      <form.Subscribe selector={state => state.values.kind}>
        {kind => kind !== 'noul' && (
          <form.Field name="options" mode="array">
            {field => {
              const limit = kind === 'score' ? MAX_SCORE_LEVELS : MAX_CHOICE_OPTIONS
              return (
                <fieldset className="mt-5">
                  <legend className={labelClass}>{kind === 'choice' ? 'Options' : 'Scale, lowest to highest'}</legend>
                  <ol className="mt-2 grid gap-2">
                    {field.state.value.map((_, index) => (
                      <li key={index} className="flex items-center gap-2">
                        <form.Field name={`options[${index}]`}>
                          {option => (
                            <input
                              aria-label={kind === 'choice' ? `Option ${index + 1}` : `Level ${index + 1}`}
                              value={option.state.value}
                              onChange={event => option.handleChange(event.target.value)}
                              onBlur={option.handleBlur}
                              placeholder={optionPlaceholders[kind][index] ?? ''}
                              maxLength={MAX_OPTION_CHARS}
                              autoComplete="off"
                              className={`${fieldClass} mt-0 h-10`}
                            />
                          )}
                        </form.Field>
                        <button
                          type="button"
                          aria-label={`Remove ${kind === 'choice' ? 'option' : 'level'} ${index + 1}`}
                          disabled={field.state.value.length <= 2}
                          onClick={() => field.removeValue(index)}
                          className="grid size-10 flex-none place-items-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
                        >
                          <XIcon className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ol>
                  {field.state.value.length < limit && (
                    <button
                      type="button"
                      onClick={() => field.pushValue('')}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                    >
                      <PlusIcon className="size-4" aria-hidden="true" />
                      {kind === 'choice' ? 'Add option' : 'Add level'}
                    </button>
                  )}
                  {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
                </fieldset>
              )
            }}
          </form.Field>
        )}
      </form.Subscribe>

      <form.Field name="details">
        {field => (
          <div className="mt-5">
            <label htmlFor={field.name} className={labelClass}>Details (optional)</label>
            <textarea
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="Paste the message, situation or data the question is about."
              rows={5}
              maxLength={MAX_DETAILS_CHARS}
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} resize-y py-2.5 leading-relaxed`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>

      <form.Subscribe selector={state => state.errorMap.onSubmit}>
        {error => typeof error === 'string' && <p role="alert" className={errorClass}>{error}</p>}
      </form.Subscribe>
      <form.Subscribe selector={state => state.isSubmitting}>
        {isSubmitting => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 h-10 rounded-full border border-input bg-foreground/10 px-6 text-sm font-medium text-foreground hover:bg-foreground/20 disabled:opacity-40"
          >
            {isSubmitting ? 'Deciding…' : 'Decide'}
          </button>
        )}
      </form.Subscribe>
    </form>
  )
}
