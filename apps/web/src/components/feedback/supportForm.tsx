import { useForm } from '@tanstack/react-form'
import { sendSupportRequest } from '../../functions/feedback'
import { supportForm, type SupportRequest } from '../../lib/support'
import { toast } from '../ui/toast'

const fieldClass = 'mt-2 w-full rounded-lg border border-border bg-secondary px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring'
const errorClass = 'mt-2 text-sm text-red-700 dark:text-red-200'
const labelClass = 'block text-xs font-medium text-muted-foreground/75'

export default function SupportForm() {
  const form = useForm({
    defaultValues: { email: '', subject: '', message: '', website: '' } as SupportRequest,
    validators: {
      onSubmit: supportForm,
      // A returned message keeps the form open and is shown above the button.
      onSubmitAsync: async ({ value }) => {
        try {
          const result = await sendSupportRequest({ data: value })
          return result.ok ? undefined : result.message
        } catch {
          return 'Your message couldn’t be sent. Please try again in a moment.'
        }
      },
    },
    onSubmit: ({ formApi }) => {
      toast.add({ type: 'success', title: 'Message sent', description: 'Thanks, we’ll reply by email.' })
      formApi.reset()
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
      <form.Field name="email">
        {field => (
          <div>
            <label htmlFor={field.name} className={labelClass}>Your email</label>
            <input
              id={field.name}
              name={field.name}
              type="email"
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="you@example.com"
              maxLength={254}
              autoComplete="email"
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} h-10`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <form.Field name="subject">
        {field => (
          <div className="mt-4">
            <label htmlFor={field.name} className={labelClass}>Subject</label>
            <input
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="My credit didn’t arrive"
              maxLength={120}
              autoComplete="off"
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} h-10`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <form.Field name="message">
        {field => (
          <div className="mt-4">
            <label htmlFor={field.name} className={labelClass}>How can we help?</label>
            <textarea
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder="Tell us what you need help with."
              rows={6}
              maxLength={4000}
              aria-invalid={field.state.meta.errors.length > 0}
              className={`${fieldClass} resize-none py-2.5 leading-relaxed`}
            />
            {field.state.meta.errors[0] && <p role="alert" className={errorClass}>{field.state.meta.errors[0].message}</p>}
          </div>
        )}
      </form.Field>
      <form.Field name="website">
        {field => (
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor={field.name}>Website</label>
            <input
              id={field.name}
              name={field.name}
              value={field.state.value}
              onChange={event => field.handleChange(event.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>
        )}
      </form.Field>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Never send a seed phrase, private key, recovery key, or chat content. For a payment issue, include the transaction signature and wallet address.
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
            {isSubmitting ? 'Sending…' : 'Send message'}
          </button>
        )}
      </form.Subscribe>
    </form>
  )
}
