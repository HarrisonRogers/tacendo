import { useForm } from '@tanstack/react-form'
import { sendBugReport } from '../../functions/feedback'
import { bugReportAreas, bugReportForm, type BugReport } from '../../lib/bugReport'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { toast } from '../ui/toast'

const fieldClass = 'mt-2 w-full rounded-lg border border-border bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring'
const errorClass = 'mt-2 text-sm text-red-700 dark:text-red-200'

type BugReportFormProps = {
  getAccessToken: () => Promise<string | null>
  // Called once the report is sent, to close the dialog.
  onSent: () => void
}

export default function BugReportForm({ getAccessToken, onSent }: BugReportFormProps) {
  const form = useForm({
    defaultValues: { area: 'chat', summary: '', details: '' } as BugReport,
    validators: {
      onSubmit: bugReportForm,
      // A returned message keeps the form open and is shown above the button.
      onSubmitAsync: async ({ value }) => {
        try {
          const token = await getAccessToken()
          const result = await sendBugReport({
            data: value,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          })
          return result.ok ? undefined : result.message
        } catch {
          return 'Your report couldn’t be sent. Please try again in a moment.'
        }
      },
    },
    onSubmit: () => {
      toast.add({ type: 'success', title: 'Bug report sent', description: 'Thanks, we’ll look into it.' })
      onSent()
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
      <form.Field name="area">
        {field => (
          <div>
            <label htmlFor={field.name} className="block text-xs font-medium text-muted-foreground/75">Area</label>
            <Select
              items={bugReportAreas}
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
              <SelectContent
                alignItemWithTrigger={false}
                className="rounded-xl border border-border bg-popover! text-foreground shadow-lg shadow-black/10 dark:shadow-black/40 ring-0 [&_[data-slot^=select-scroll]]:hidden"
              >
                {bugReportAreas.map(area => (
                  <SelectItem key={area.value} value={area.value} className="rounded-lg text-foreground/80">
                    {area.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <form.Field name="summary">
        {field => (
          <div className="mt-4">
            <label htmlFor={field.name} className="block text-xs font-medium text-muted-foreground/75">Summary</label>
            <input
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="The reply stopped halfway"
              maxLength={120}
              autoComplete="off"
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} h-10`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <form.Field name="details">
        {field => (
          <div className="mt-4">
            <label htmlFor={field.name} className="block text-xs font-medium text-muted-foreground/75">What happened?</label>
            <textarea
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="What you did, what you expected, and what happened instead."
              rows={5}
              maxLength={4000}
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} resize-none py-2.5 leading-relaxed`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Please don’t include prompts, replies, or personal details. We only need enough to reproduce the problem.
      </p>
      <form.Subscribe selector={state => state.errorMap.onSubmit}>
        {error => typeof error === 'string' && <p role="alert" className={errorClass}>{error}</p>}
      </form.Subscribe>
      <form.Subscribe selector={state => state.isSubmitting}>
        {isSubmitting => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 h-10 rounded-full border border-input bg-foreground/10 px-6 text-sm font-medium hover:bg-foreground/20 disabled:opacity-40"
          >
            {isSubmitting ? 'Sending…' : 'Send report'}
          </button>
        )}
      </form.Subscribe>
    </form>
  )
}
