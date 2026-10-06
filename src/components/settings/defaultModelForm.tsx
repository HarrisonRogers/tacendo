import { useForm } from '@tanstack/react-form'
import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '../../../convex/_generated/api'
import { defaultModelForm } from '../../../convex/users/lib/modelPreference'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'

type DefaultModelFormProps = {
  models: { key: string, name: string, privacy?: string }[]
  // Used when nothing is saved: the selected provider's application default.
  appDefault: string
  saved: string | null
}

export default function DefaultModelForm({ models, appDefault, saved }: DefaultModelFormProps) {
  const setDefaultModel = useMutation(api.users.mutations.preferences.setDefaultModel)
  // With nothing saved, the app default is shown as the current choice.
  const current = saved ?? appDefault
  const form = useForm({
    defaultValues: { model: current },
    validators: {
      onSubmit: defaultModelForm,
      // Saving is the async submit validator, so a failed save surfaces as a
      // form error. Runs only once the schema passes.
      onSubmitAsync: async ({ value }) => {
        try {
          await setDefaultModel({ model: value.model })
        } catch (error) {
          return error instanceof ConvexError && typeof error.data === 'string'
            ? error.data
            : 'Unable to save your default model. Please retry.'
        }
      },
    },
  })

  // A saved model the active provider doesn't offer stays listed so the form reflects it;
  // the workspace falls back to the app default until it's changed.
  const savedUnavailable = saved !== null && !models.some(model => model.key === saved)
  const items = [
    ...(savedUnavailable ? [{ value: saved, label: `${saved} (unavailable)` }] : []),
    ...models.map(model => ({ value: model.key, label: model.privacy ? `${model.name} (${model.privacy})` : model.name })),
  ]

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="mt-6"
    >
      <form.Field name="model">
        {field => (
          <>
            <label htmlFor={field.name} className="block text-xs font-medium text-muted-foreground/75">Model</label>
            <Select
              items={items}
              value={field.state.value}
              onValueChange={value => { if (value) field.handleChange(value) }}
              onOpenChange={open => { if (!open) field.handleBlur() }}
            >
              <SelectTrigger
                id={field.name}
                className="mt-2 h-10! w-full rounded-lg border-border bg-secondary! px-3 text-foreground hover:bg-secondary/80! focus-visible:border-border focus-visible:ring-2 focus-visible:ring-ring [&>svg]:text-muted-foreground!"
              >
                <SelectValue />
              </SelectTrigger>
              {/* Opens below the trigger and scrolls natively, without scroll arrows. */}
              <SelectContent
                alignItemWithTrigger={false}
                className="max-h-72 rounded-xl border border-border bg-popover! text-foreground shadow-lg shadow-black/10 dark:shadow-black/40 ring-0 [&_[data-slot^=select-scroll]]:hidden"
              >
                {items.map(item => (
                  <SelectItem key={item.value} value={item.value} className="rounded-lg text-foreground/80">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {field.state.meta.errors[0] && (
              <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-200">{field.state.meta.errors[0].message}</p>
            )}
          </>
        )}
      </form.Field>
      <form.Subscribe selector={state => [state.isSubmitting, state.isSubmitSuccessful, state.values.model, state.errors] as const}>
        {([isSubmitting, isSubmitSuccessful, model, errors]) => {
          const error = errors.find(e => typeof e === 'string')
          const unchanged = model === current
          return (
            <>
              {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-200">{error}</p>}
              <div className="mt-6 flex items-center gap-4">
                <button
                  type="submit"
                  disabled={isSubmitting || unchanged}
                  className="h-10 rounded-full border border-input bg-foreground/10 px-6 text-sm font-medium hover:bg-foreground/20 disabled:opacity-40"
                >
                  {isSubmitting ? 'Saving…' : 'Save'}
                </button>
                <p role="status" className="text-sm text-muted-foreground">
                  {isSubmitSuccessful && unchanged && !isSubmitting ? 'Saved.' : ''}
                </p>
              </div>
            </>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
