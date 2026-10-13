import { seo } from './seo'

export const legalContactEmail = 'help@tacendo.com'

export const legalUpdatedAt = '2026-10-13'
export const legalUpdatedLabel = '13 October 2026'

// Keep legal pages out of search results. Pages remain public.
export function legalHead(title: string, description: string, path: string) {
  return seo({ title, description, path, noindex: true })
}
