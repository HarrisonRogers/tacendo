// Public business details supplied by the operator. Never put secrets here.
export const legalOperator = {
  name: 'HTech',
  email: 'help@tacendo.com',
}

export const legalUpdatedAt = '2026-10-07'
export const legalUpdatedLabel = '7 October 2026'

export function legalHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} — Tacendo` },
      { name: 'description', content: description },
      // Discourage indexing of business contact details. Pages remain public.
      { name: 'robots', content: 'noindex' },
    ],
  }
}
