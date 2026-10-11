import { seo } from './seo'

export const legalContactEmail = 'help@tacendo.com'

export const legalUpdatedAt = '2026-10-11'
export const legalUpdatedLabel = '11 October 2026'

// Keep legal pages out of search results. Pages remain public.
export function legalHead(title: string, description: string, path: string) {
  return seo({ title, description, path, noindex: true })
}
