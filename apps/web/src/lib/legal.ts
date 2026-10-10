export const legalContactEmail = 'help@tacendo.com'

export const legalUpdatedAt = '2026-10-11'
export const legalUpdatedLabel = '11 October 2026'

export function legalHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} — Tacendo` },
      { name: 'description', content: description },
      // Keep legal pages out of search results. Pages remain public.
      { name: 'robots', content: 'noindex' },
    ],
  }
}
