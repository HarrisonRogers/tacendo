import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from 'motion/react';
import DecryptedText from '../components/effects/decryptedText';
import ShapeWaves from '../components/effects/shapeWaves';
import MessagePath from '../components/home/messagePath';
import PromptNav, {
  HERO_GAP,
  HERO_HEIGHT,
  HERO_WORDMARK_HEIGHT,
  isPlainClick,
  NAV_BOTTOM,
} from '../components/home/promptNav';
import StorageDemo from '../components/home/storageDemo';
import { useTheme } from '../components/theme/themeProvider';
import { canvasColors } from '../lib/theme';

export const Route = createFileRoute('/')({
  ssr: true,
  head: () => ({
    meta: [
      {
        name: 'description',
        content:
          'AI chat with TEE and Incognito model options. Saved chats are encrypted in your browser.',
      },
    ],
  }),
  component: Home,
});

// The content fades out as it scrolls up to the docked navbar, so the navbar
// always sits over the backdrop rather than the content, without a hard edge.
// It's fully hidden from the navbar's bottom up, and fully shown this far below it.
const CONTENT_FADE = 64;
// Share of the hero scrolled past before the wordmark dissolves.
const WORDMARK_HIDE_AT = 0.15;
// How much the backdrop is muted behind the content, so the text stays readable.
const BACKDROP_DIM = 0.85;
// The backdrop draws the wordmark out of its cells, so on narrow screens the
// cells shrink to give the wordmark enough rows to stay legible.
const WORDMARK_ROWS = 15;
const MIN_CELL_SIZE = 4;
const MAX_CELL_SIZE = 10;

function Home() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  // The prompt and hint wait for the background's intro, so they don't appear first.
  const [backdropReady, setBackdropReady] = useState(false);
  const navigatingRef = useRef(false);
  const promptRef = useRef('');
  const promptAnchorRef = useRef<HTMLDivElement>(null);
  const promptBarRef = useRef<HTMLDivElement>(null);
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const hintOpacity = useTransform(scrollY, [0, 120], [1, 0]);
  // The content's top in page coordinates. Starts unbounded so nothing is
  // masked until it's measured, matching the server render.
  const contentTop = useMotionValue(Infinity);
  const contentMask = useTransform(() => {
    const top = contentTop.get();
    if (!Number.isFinite(top)) return 'none';
    // Where the navbar's bottom falls within the content.
    const start = NAV_BOTTOM - (top - Math.max(0, scrollY.get()));
    return `linear-gradient(to bottom, transparent ${start}px, black ${start + CONTENT_FADE}px)`;
  });
  const { resolvedTheme } = useTheme();
  // The canvas can't read CSS variables, so it gets the theme's colors directly.
  const colors = canvasColors[resolvedTheme];

  // The wordmark belongs to the intro, so it dissolves once the page scrolls on.
  const [wordmarkHidden, setWordmarkHidden] = useState(false);
  const [cellSize, setCellSize] = useState(MAX_CELL_SIZE);
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  useMotionValueEvent(heroProgress, 'change', (value) =>
    setWordmarkHidden(value > WORDMARK_HIDE_AT),
  );
  useEffect(() => {
    setWordmarkHidden(heroProgress.get() > WORDMARK_HIDE_AT);
  }, [heroProgress]);
  // Mutes the backdrop as the content comes up over it. The function form keeps
  // it on the main thread: a range mapping would hand it to the browser's scroll
  // timeline, which drops the value once the hero leaves the viewport.
  const backdropDim = useTransform(
    () =>
      Math.min(
        1,
        Math.max(
          0,
          (heroProgress.get() - WORDMARK_HIDE_AT) / (0.6 - WORDMARK_HIDE_AT),
        ),
      ) * BACKDROP_DIM,
  );

  // Shows them anyway if the background is slow or never draws.
  useEffect(() => {
    const timeout = window.setTimeout(() => setBackdropReady(true), 3000);
    return () => window.clearTimeout(timeout);
  }, []);

  // The wordmark's box follows the viewport, so the cells are resized with it.
  useEffect(() => {
    const wordmark = wordmarkRef.current;
    if (!wordmark) return;
    const measure = () => {
      const height = wordmark.getBoundingClientRect().height;
      if (height <= 0) return;
      setCellSize(
        Math.min(
          MAX_CELL_SIZE,
          Math.max(MIN_CELL_SIZE, Math.floor(height / WORDMARK_ROWS)),
        ),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wordmark);
    return () => observer.disconnect();
  }, []);

  // The content starts below the hero, which follows the dynamic viewport height.
  useEffect(() => {
    const hero = heroRef.current;
    const content = contentRef.current;
    if (!hero || !content) return;
    const measure = () =>
      contentTop.set(content.getBoundingClientRect().top + window.scrollY);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [contentTop]);

  const openChat = () => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    const prompt = promptRef.current;
    void router.navigate({ to: '/chat', search: prompt ? { prompt } : {} });
  };

  const startChat = (prompt: string) => {
    if (exiting) return;
    promptRef.current = prompt;
    setExiting(true);
    void router.preloadRoute({ to: '/chat' }).catch(() => {});
  };

  return (
    <main aria-busy={exiting} className="relative isolate text-foreground">
      <PromptNav
        anchorRef={promptAnchorRef}
        barRef={promptBarRef}
        revealed={backdropReady}
        exiting={exiting}
        onSubmit={startChat}
      />
      {/* Pinned behind the page, so it stays in view while the content scrolls over it. */}
      <div className="fixed inset-x-0 top-0 -z-10 h-dvh">
        <ShapeWaves
          // The server renders the dark colors before the theme is known, so the
          // backdrop follows the CSS token to avoid a flash in light mode.
          className="bg-background!"
          text="Tacendo"
          fontFamily="'Outfit Variable', sans-serif"
          textRef={wordmarkRef}
          textHidden={wordmarkHidden}
          shapes="mixed"
          cellSize={cellSize}
          dotSize={0.75}
          color={colors.ink}
          hoverColor={colors.highlight}
          backgroundColor={colors.background}
          speed={1}
          scale={1}
          contrast={1}
          brightness={0.4}
          flow={0}
          direction={0}
          fade={0.25}
          interactive={false}
          splashRadius={18}
          splashStrength={0.4}
          // The glow only suits light shapes on a dark background.
          glow={resolvedTheme === 'dark' ? 0.35 : 0}
          // Clears the shapes around the prompt bar so it sits in the backdrop
          // rather than over it, following the bar as it docks.
          cutoutRef={promptBarRef}
          cutoutPadding={4}
          intro
          introDuration={1.6}
          exiting={exiting}
          onExitComplete={openChat}
          onReady={() => setBackdropReady(true)}
          onError={() => setBackdropReady(true)}
          paused={false}
        />
        <motion.div
          aria-hidden="true"
          style={{ opacity: backdropDim }}
          className="absolute inset-0 bg-background"
        />
      </div>
      <section
        ref={heroRef}
        aria-label="Intro"
        className="relative grid min-h-dvh place-items-center"
      >
        <h1 className="sr-only">Tacendo</h1>
        {/* The wordmark and prompt are centered as one group. Both slots are empty:
            the backdrop draws the wordmark into its box, and the prompt bar is fixed
            so it can dock, starting where its slot sits. */}
        <div
          aria-hidden="true"
          className="pointer-events-none flex w-full flex-col items-center"
          style={{ gap: HERO_GAP }}
        >
          <div
            ref={wordmarkRef}
            className="w-[90vw]"
            style={{ height: HERO_WORDMARK_HEIGHT }}
          />
          <div
            ref={promptAnchorRef}
            className="w-full"
            style={{ height: HERO_HEIGHT }}
          />
        </div>
        {/* Hidden on short screens, where it would sit under the prompt bar. */}
        <motion.div
          style={{ opacity: hintOpacity }}
          className="absolute bottom-4 [@media(max-height:32rem)]:hidden"
        >
          <a
            href="#how-it-works"
            tabIndex={exiting || !backdropReady ? -1 : undefined}
            className={`inline-flex min-h-10 items-center gap-1.5 px-3 text-[13px] text-muted-foreground transition-[color,opacity,translate] duration-300 hover:text-foreground motion-reduce:transition-none ${
              exiting
                ? 'translate-y-2 opacity-0'
                : backdropReady
                  ? 'translate-y-0 opacity-100 delay-1500 duration-700 ease-out'
                  : 'pointer-events-none translate-y-2 opacity-0'
            }`}
          >
            How it works
            <span className="inline-flex" aria-hidden="true">
              <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} />
            </span>
          </a>
        </motion.div>
        {exiting && (
          <span role="status" className="sr-only">
            Opening chat…
          </span>
        )}
      </section>

      <motion.div
        ref={contentRef}
        style={{ maskImage: contentMask, WebkitMaskImage: contentMask }}
        // Fades with the backdrop when leaving for chat from further down the page.
        inert={exiting}
        className={`transition-opacity duration-300 motion-reduce:transition-none ${exiting ? 'opacity-0' : 'opacity-100'}`}
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <section
            id="how-it-works"
            aria-labelledby="home-heading"
            className="scroll-mt-18 pt-24 pb-14 sm:pt-32"
          >
            <h2
              id="home-heading"
              className="max-w-3xl font-heading text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl"
            >
              <DecryptedText
                text="Chats you can read. Records we can’t."
                animateOn="view"
                sequential
                speed={35}
                encryptedClassName="text-brand"
              />
            </h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Choose models that run inside trusted execution environments, or
              Incognito models processed by their provider. Your chats stay in your browser by default. Turn on
              sync and they’re encrypted on your device first, so our database
              only ever holds ciphertext.
            </p>
          </section>

          <section
            aria-label="What you see and what we store"
            className="pb-24"
          >
            <StorageDemo />
          </section>

          <section
            id="message-path"
            aria-labelledby="message-path-heading"
            className="scroll-mt-20 space-y-6 pb-24"
          >
            <div className="space-y-2">
              <h2
                id="message-path-heading"
                className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl"
              >
                Where a message goes
              </h2>
              <p className="max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                Every hop uses HTTPS, and each one decrypts what it receives.
                The trusted execution environment is the one step that keeps
                your words hidden from the people running it. Tacendo isn’t
                end-to-end encrypted.
              </p>
            </div>
            <MessagePath />
            <Link
              to="/docs"
              hash="limits"
              className="inline-flex min-h-11 items-center text-sm font-medium text-link underline decoration-link-underline underline-offset-4"
            >
              What we don’t claim
            </Link>
          </section>

          <section aria-labelledby="home-cta-heading" className="pb-24">
            <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl border border-border bg-card p-8 sm:p-10">
              <div className="space-y-2">
                <h2
                  id="home-cta-heading"
                  className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl"
                >
                  Ask anything. We’ll keep quiet.
                </h2>
                <p className="text-[15px] text-muted-foreground">
                  Sign in with a Solana wallet. No email, no name.
                </p>
              </div>
              <Link
                to="/chat"
                preload="intent"
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  startChat('');
                }}
                className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
              >
                Start chatting
              </Link>
            </div>
          </section>
        </div>

        <footer className="border-t border-border/50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
            <span>Tacendo</span>
            <Link
              to="/docs"
              className="transition-colors hover:text-foreground"
            >
              Security docs
            </Link>
          </div>
        </footer>
      </motion.div>
    </main>
  );
}
