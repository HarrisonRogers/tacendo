import { useRef } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { z } from 'zod'
import BranchedMenu from '../components/docs/branchedMenu'
import { docsGroups, docsSections } from '../components/docs/securityDocs'

const docsSearchSchema = z.object({
  section: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/docs')({
  validateSearch: docsSearchSchema,
  head: () => ({
    meta: [
      { title: 'Security & privacy — Private AI' },
      { name: 'description', content: 'How Private AI encrypts and handles your chats, and what you are trusting when you use it.' },
    ],
  }),
  component: Docs,
})

const menuItems = docsGroups.map(group => ({
  label: group.label,
  children: group.sections.map(section => ({ value: section.id, label: section.label, icon: section.icon })),
}))
const allGroupsOpen = docsGroups.map((_, index) => index)

function Docs() {
  const { section: sectionId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const articleRef = useRef<HTMLElement>(null)
  const section = docsSections.find(candidate => candidate.id === sectionId) ?? docsSections[0]

  const selectSection = (id: string) => {
    void navigate({ search: { section: id }, replace: true, resetScroll: false })
    // On narrow screens the menu sits above the article, so bring the article into view.
    if (window.matchMedia('(max-width: 767px)').matches) {
      articleRef.current?.scrollIntoView({ block: 'start' })
    }
  }

  return (
    <div className="min-h-dvh bg-[#120f17] text-zinc-300">
      <header className="border-b border-white/5">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="font-heading text-lg font-medium tracking-tight text-zinc-100">Private AI</Link>
          <Link
            to="/chat"
            className="rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/30 focus-visible:outline-none"
          >
            Start a chat
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[15rem_1fr] md:gap-14 md:py-14">
        <aside className="md:sticky md:top-10 md:self-start">
          <p className="mb-4 text-xs font-medium tracking-wide text-zinc-500 uppercase">Security & privacy</p>
          <BranchedMenu
            items={menuItems}
            defaultOpen={allGroupsOpen}
            defaultActive={section.id}
            onSelect={selectSection}
            color="#d4d4d8"
            accentColor="#b39dff"
            lineColor="rgb(255 255 255 / 12%)"
            width={240}
          />
        </aside>

        <article ref={articleRef} aria-labelledby="docs-section-title" className="min-w-0 scroll-mt-6">
          <div key={section.id} className="loading-enter space-y-5 text-[15px] leading-7">
            <span className="inline-flex text-[#b39dff]" aria-hidden="true">
              <HugeiconsIcon icon={section.icon} size={22} strokeWidth={1.8} />
            </span>
            <h1 id="docs-section-title" className="font-heading text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">
              {section.title}
            </h1>
            {section.body}
          </div>
        </article>
      </div>
    </div>
  )
}
