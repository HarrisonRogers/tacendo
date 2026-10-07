import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { legalContactEmail, legalUpdatedAt, legalUpdatedLabel } from '../../lib/legal'
import SiteFooter from '../ui/siteFooter'

export type LegalDocument = {
  title: string
  description: string
  sections: { id: string; title: string; body: ReactNode }[]
}

export function LegalContact() {
  return <a href={`mailto:${legalContactEmail}`}>{legalContactEmail}</a>
}

export default function LegalPage({ document }: { document: LegalDocument }) {
  const articleRef = useRef<HTMLElement>(null)
  const [activeId, setActiveId] = useState(document.sections[0]?.id)

  useEffect(() => {
    const article = articleRef.current
    if (!article) return
    const page = article.ownerDocument
    const sections = document.sections.map(section => page.getElementById(section.id))
    let frame = 0

    const update = () => {
      frame = 0
      let current = document.sections[0]?.id
      if (window.innerHeight + window.scrollY >= page.documentElement.scrollHeight - 2) {
        // The final section may be too short to reach the activation line.
        current = document.sections.at(-1)?.id
      } else {
        sections.forEach((section, index) => {
          if (section && section.getBoundingClientRect().top <= 120) {
            current = document.sections[index].id
          }
        })
      }
      setActiveId(current)
    }

    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    window.addEventListener('hashchange', scheduleUpdate)
    const observer = new ResizeObserver(scheduleUpdate)
    observer.observe(article)

    return () => {
      window.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      window.removeEventListener('hashchange', scheduleUpdate)
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [document.sections])

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border/50">
        <div className="mx-auto flex min-h-15 max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="font-heading text-lg font-medium tracking-tight">Tacendo</Link>
          <Link to="/chat" className="rounded-full border border-input bg-foreground/10 px-4 py-1.5 text-sm font-medium hover:bg-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            Start chatting
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-12 max-w-3xl">
          <p className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Legal</p>
          <h1 id="legal-title" className="font-heading text-4xl font-semibold tracking-tight sm:text-5xl">{document.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{document.description}</p>
          <p className="mt-5 text-sm text-muted-foreground">Last updated <time dateTime={legalUpdatedAt}>{legalUpdatedLabel}</time></p>
        </div>

        <div className="grid gap-10 md:grid-cols-[13rem_1fr] md:gap-16">
          <nav aria-label="On this page" className="md:sticky md:top-10 md:self-start">
            <p className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">On this page</p>
            <ol className="space-y-1 text-sm text-muted-foreground">
              {document.sections.map(section => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    aria-current={activeId === section.id ? 'location' : undefined}
                    data-active={activeId === section.id ? '' : undefined}
                    className="inline-flex min-h-9 items-center rounded-sm border-l-2 border-transparent pl-3 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring data-[active]:border-brand data-[active]:font-medium data-[active]:text-brand motion-reduce:transition-none"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <article ref={articleRef} aria-labelledby="legal-title" className="min-w-0 max-w-3xl divide-y divide-border/50">
            {document.sections.map(section => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className="scroll-mt-8 space-y-4 py-8 text-[15px] leading-7 text-foreground/80 first:pt-0 [&_a]:text-link [&_a]:underline [&_a]:decoration-link-underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-ring [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5"
              >
                <h2 id={`${section.id}-title`} className="font-heading text-2xl font-semibold tracking-tight text-foreground">{section.title}</h2>
                {section.body}
              </section>
            ))}
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
