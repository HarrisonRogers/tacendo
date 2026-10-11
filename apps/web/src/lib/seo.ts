export const siteName = 'Tacendo'

// Social cards, canonical links and the sitemap need absolute URLs. Set
// VITE_SITE_URL on preview deployments so their links point back at themselves.
const defaultSiteUrl = import.meta.env.DEV ? 'http://localhost:3000' : 'https://tacendo.com'
export const siteUrl = ((import.meta.env.VITE_SITE_URL as string | undefined)?.trim() || defaultSiteUrl)
  .replace(/\/+$/, '')

export const siteDescription =
  'Private AI chat. TEE models run in sealed hardware. Saved chats are encrypted on your device so only you can read them.'

// public/ogImage.png, shown when a link to any page is shared.
const shareImage = {
  path: '/ogImage.png',
  width: '1200',
  height: '630',
  alt: 'Tacendo: Ask anything. We’ll keep quiet.',
}

// Pages that search engines should list, for /sitemap.xml.
export const indexedPaths = ['/', '/docs', '/support']

export function absoluteUrl(path: string) {
  return new URL(path, `${siteUrl}/`).href
}

// Tags shared by every page. Routes add their own title, description and URL
// with seo(); the deepest route's tag wins when both set the same one.
export const baseMeta = [
  { name: 'description', content: siteDescription },
  { name: 'application-name', content: siteName },
  { name: 'apple-mobile-web-app-title', content: siteName },
  { property: 'og:site_name', content: siteName },
  { property: 'og:type', content: 'website' },
  { property: 'og:locale', content: 'en_US' },
  { property: 'og:image', content: absoluteUrl(shareImage.path) },
  { property: 'og:image:type', content: 'image/png' },
  { property: 'og:image:width', content: shareImage.width },
  { property: 'og:image:height', content: shareImage.height },
  { property: 'og:image:alt', content: shareImage.alt },
  { name: 'twitter:card', content: 'summary_large_image' },
  { name: 'twitter:image', content: absoluteUrl(shareImage.path) },
  { name: 'twitter:image:alt', content: shareImage.alt },
]

type SeoOptions = {
  // Shown before " — Tacendo". Leave unset for the home page.
  title?: string
  // Keep under ~120 characters so it isn't cut off in mobile results.
  description?: string
  path: string
  // Keep the page out of search results. It still gets a social card.
  noindex?: boolean
}

export function seo({ title, description = siteDescription, path, noindex = false }: SeoOptions) {
  const fullTitle = title ? `${title} — ${siteName}` : `${siteName} — Private AI chat`
  const url = absoluteUrl(path)

  return {
    meta: [
      { title: fullTitle },
      { name: 'description', content: description },
      { property: 'og:title', content: fullTitle },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { name: 'twitter:title', content: fullTitle },
      { name: 'twitter:description', content: description },
      { name: 'twitter:url', content: url },
      { name: 'robots', content: noindex ? 'noindex' : 'index, follow' },
    ],
    // A canonical link would contradict noindex, so those pages leave it out.
    links: noindex ? [] : [{ rel: 'canonical', href: url }],
  }
}

// Structured data for the home page, so search engines know the site's name and logo.
export const siteStructuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: siteName,
      url: absoluteUrl('/'),
      logo: absoluteUrl('/brand/appIconLight.png'),
    },
    {
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: siteName,
      url: absoluteUrl('/'),
      description: siteDescription,
      publisher: { '@id': `${siteUrl}/#organization` },
    },
  ],
}
