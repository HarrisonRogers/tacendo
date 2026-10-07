import { useEffect, useRef, useState, type RefObject } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { createFileRoute, Link } from '@tanstack/react-router';
import BranchedMenu from '../components/docs/branchedMenu';
import { docsGroups, docsSections } from '../components/docs/securityDocs';
import SiteFooter from '../components/ui/siteFooter';

export const Route = createFileRoute('/docs')({
  head: () => ({
    meta: [
      { title: 'Security & privacy — Tacendo' },
      {
        name: 'description',
        content:
          'How Tacendo encrypts and handles your chats, and what you are trusting when you use it.',
      },
    ],
  }),
  component: Docs,
});

const menuItems = docsGroups.map((group) => ({
  label: group.label,
  children: group.sections.map((section) => ({
    value: section.id,
    label: section.label,
    icon: section.icon,
  })),
}));
const allGroupsOpen = docsGroups.map((_, index) => index);

// A section counts as "in view" once its top edge passes this far down the viewport.
const ACTIVE_OFFSET = 120;

function releaseScrollLock(lock: RefObject<number | undefined>, delay: number) {
  window.clearTimeout(lock.current);
  lock.current = window.setTimeout(() => {
    lock.current = undefined;
  }, delay);
}

function Docs() {
  const navigate = Route.useNavigate();
  const [activeId, setActiveId] = useState(docsSections[0].id);
  // While a menu click is smooth-scrolling, hold the clicked section instead of
  // lighting up every section the scroll passes on the way.
  const scrollLock = useRef<number | undefined>(undefined);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;
      let current = docsSections[0].id;
      if (atBottom) {
        current = docsSections[docsSections.length - 1].id;
      } else {
        for (const section of docsSections) {
          const element = document.getElementById(section.id);
          if (element && element.getBoundingClientRect().top <= ACTIVE_OFFSET)
            current = section.id;
        }
      }
      setActiveId(current);
    };

    const onScroll = () => {
      if (scrollLock.current !== undefined) {
        // Release the lock once scrolling settles; the next scroll resumes tracking.
        releaseScrollLock(scrollLock, 150);
        return;
      }
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(scrollLock.current);
    };
  }, []);

  const selectSection = (id: string) => {
    const element = document.getElementById(id);
    if (!element) return;
    // Longer first wait covers a click that doesn't need to scroll at all.
    releaseScrollLock(scrollLock, 300);
    setActiveId(id);
    element.scrollIntoView({ block: 'start' });
    void navigate({
      hash: id,
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
    });
  };

  return (
    <div className="min-h-dvh bg-background text-foreground/80">
      <header className="border-b border-border/50">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="font-heading text-lg font-medium tracking-tight text-foreground"
          >
            Tacendo
          </Link>
          <Link
            to="/chat"
            className="rounded-full border border-input bg-foreground/10 px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Start chatting
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[15rem_1fr] md:gap-14 md:py-14">
        <aside className="md:sticky md:top-10 md:self-start">
          <p className="mb-4 text-xs font-medium tracking-wide text-muted-foreground/75 uppercase">
            Security & privacy
          </p>
          <BranchedMenu
            items={menuItems}
            defaultOpen={allGroupsOpen}
            active={activeId}
            onSelect={selectSection}
            color="color-mix(in oklab, var(--foreground) 85%, transparent)"
            accentColor="var(--brand)"
            lineColor="color-mix(in oklab, var(--foreground) 12%, transparent)"
            width={240}
          />
        </aside>

        <article aria-labelledby="docs-title" className="min-w-0">
          <h1 id="docs-title" className="sr-only">
            Security & privacy
          </h1>
          <div className="divide-y divide-border/50">
            {docsSections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className="scroll-mt-10 space-y-5 py-12 text-[15px] leading-7 first:pt-0 last:pb-0"
              >
                <span className="inline-flex text-brand" aria-hidden="true">
                  <HugeiconsIcon
                    icon={section.icon}
                    size={22}
                    strokeWidth={1.8}
                  />
                </span>
                <h2
                  id={`${section.id}-title`}
                  className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
                >
                  {section.title}
                </h2>
                {section.body}
              </section>
            ))}
          </div>
        </article>
      </div>
      <SiteFooter />
    </div>
  );
}
