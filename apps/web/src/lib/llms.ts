import type { ReactNode } from 'react'
import { docsDescription, docsSections, docsTitle } from '../components/docs/securityDocs'
import { CHAPTERS } from '../components/home/lockStory'
import { privacyDocument, termsDocument } from '../components/legal/legalDocuments'
import type { LegalDocument } from '../components/legal/legalPage'
import { legalContactEmail, legalUpdatedLabel } from './legal'
import { toMarkdown } from './markdown'
import { absoluteUrl, siteDescription, siteName } from './seo'

// Markdown copies of the public pages for AI assistants and crawlers, following
// llmstxt.org: /llms.txt indexes them, each page is also served at its path plus
// .md, and /llms-full.txt has them all in one file. They're built from the same
// content the pages render, so they stay in sync with them.

type Section = { title: string; body: ReactNode }

function page(title: string, description: string, path: string, sections: Section[], extra: string[] = []) {
  return [
    `# ${title}`,
    `> ${description}`,
    `Web page: ${absoluteUrl(path)}`,
    ...extra,
    ...sections.map(section => `## ${section.title}\n\n${toMarkdown(section.body)}`),
  ].join('\n\n')
}

function legalPage(document: LegalDocument, path: string) {
  return page(document.title, document.description, path, document.sections, [`Last updated: ${legalUpdatedLabel}`])
}

const pages = [
  {
    path: '/docs',
    title: docsTitle,
    note: 'How chats are encrypted and handled, who you are trusting, what Tacendo doesn’t claim, and how to verify it in your browser.',
    markdown: () => page(docsTitle, docsDescription, '/docs', docsSections),
  },
  {
    path: '/support',
    title: 'Support',
    note: `How to get help. Email: ${legalContactEmail}`,
    markdown: () => page('Support', `Get help with ${siteName}.`, '/support', [], [
      `Send us a message with the form at ${absoluteUrl('/support')} and we’ll reply by email. You can also write to ${legalContactEmail}.`,
    ]),
  },
  {
    path: '/privacy',
    title: privacyDocument.title,
    note: privacyDocument.description,
    markdown: () => legalPage(privacyDocument, '/privacy'),
  },
  {
    path: '/terms',
    title: termsDocument.title,
    note: termsDocument.description,
    markdown: () => legalPage(termsDocument, '/terms'),
  },
] as const

export type MarkdownPath = (typeof pages)[number]['path']

export function pageMarkdown(path: MarkdownPath) {
  return pages.find(entry => entry.path === path)!.markdown()
}

// The home page's story, plus the points the rest of the site covers in detail.
// The summary and links follow llmstxt.org: a title, a quoted summary, details
// without headings, then sections of links.
function intro() {
  return [
    `# ${siteName}`,
    `> ${siteDescription}`,
    [
      ...CHAPTERS.map(chapter => `- **${chapter.kicker}: ${chapter.title}** ${chapter.body}`),
      '- **Sign-in:** Try a few messages free, then sign in with a Solana wallet. No email or name.',
      '- **Payment:** Prepaid USD credits, topped up with stablecoins on Solana. No subscription.',
      '- **Limits:** Our server still sees metadata such as the chosen model, request sizes, token usage and timing. Models labelled Incognito, when offered, run outside a TEE and send the conversation to an upstream model provider.',
    ].join('\n'),
  ]
}

const linkTo = (path: string, title: string, note: string) => `- [${title}](${absoluteUrl(`${path}.md`)}): ${note}`

export function llmsTxt() {
  const [docs, support, privacy, terms] = pages
  return [
    ...intro(),
    `## Docs\n\n${[docs, support].map(entry => linkTo(entry.path, entry.title, entry.note)).join('\n')}`,
    `## Legal\n\n${[privacy, terms].map(entry => linkTo(entry.path, entry.title, entry.note)).join('\n')}`,
    `## Optional\n\n- [Everything in one file](${absoluteUrl('/llms-full.txt')}): The pages above combined.`,
  ].join('\n\n') + '\n'
}

export function llmsFullTxt() {
  return [...intro(), ...pages.map(entry => entry.markdown())].join('\n\n') + '\n'
}

export function markdownResponse(markdown: string) {
  return new Response(markdown.endsWith('\n') ? markdown : `${markdown}\n`, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
