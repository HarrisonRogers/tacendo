import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { motion, useScroll, useTransform } from 'motion/react';
import DecryptedText from '../components/effects/decryptedText';
import ShapeWaves from '../components/effects/shapeWaves';
import MessagePath from '../components/home/messagePath';
import PromptNav, { HERO_PROMPT_TOP } from '../components/home/promptNav';
import StorageDemo from '../components/home/storageDemo';
import { useTheme } from '../components/theme/themeProvider';
import { canvasColors } from '../lib/theme';

export const Route = createFileRoute('/')({
  ssr: true,
  head: () => ({
    meta: [
      {
        name: 'description',
        content: 'Private AI chat on open-weight models that run in trusted execution environments. Saved chats are encrypted in your browser.',
      },
    ],
  }),
  component: Home,
});

function Home() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  // The prompt and hint wait for the background's intro, so they don't appear first.
  const [backdropReady, setBackdropReady] = useState(false);
  const navigatingRef = useRef(false);
  const promptRef = useRef('');
  const promptAnchorRef = useRef<HTMLDivElement>(null);
  const promptBarRef = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const hintOpacity = useTransform(scrollY, [0, 120], [1, 0]);
  const { resolvedTheme } = useTheme();
  // The canvas can't read CSS variables, so it gets the theme's colors directly.
  const colors = canvasColors[resolvedTheme];

  // Shows them anyway if the background is slow or never draws.
  useEffect(() => {
    const timeout = window.setTimeout(() => setBackdropReady(true), 3000);
    return () => window.clearTimeout(timeout);
  }, []);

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
    <main aria-busy={exiting} className="bg-background text-foreground">
      <PromptNav anchorRef={promptAnchorRef} barRef={promptBarRef} revealed={backdropReady} exiting={exiting} onSubmit={startChat} />
      <section aria-label="Intro" className="relative isolate grid min-h-dvh place-items-center overflow-hidden">
        <h1 className="sr-only">Tacendo</h1>
        <ShapeWaves
          // The server renders the dark colors before the theme is known, so the
          // backdrop follows the CSS token to avoid a flash in light mode.
          className="bg-background!"
          text="Tacendo"
          textSize={0.6}
          shapes="mixed"
          cellSize={10}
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
          cutoutPadding={12}
          intro
          introDuration={1.6}
          exiting={exiting}
          onExitComplete={openChat}
          onReady={() => setBackdropReady(true)}
          onError={() => setBackdropReady(true)}
          paused={false}
        />
        {/* Marks where the prompt bar starts; the bar itself is fixed so it can dock. */}
        <div
          ref={promptAnchorRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0"
          style={{ top: HERO_PROMPT_TOP }}
        />
        {/* Hidden on short screens, where it would sit under the prompt bar. */}
        <motion.div style={{ opacity: hintOpacity }} className="absolute bottom-4 [@media(max-height:32rem)]:hidden">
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
        {exiting && <span role="status" className="sr-only">Opening chat…</span>}
      </section>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <section id="how-it-works" aria-labelledby="home-heading" className="scroll-mt-6 pt-24 pb-14 sm:pt-32">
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
            Tacendo runs open-weight models inside trusted execution environments. Your chats stay
            in your browser by default. Turn on sync and they’re encrypted on your device first, so
            our database only ever holds ciphertext.
          </p>
        </section>

        <section aria-label="What you see and what we store" className="pb-24">
          <StorageDemo />
        </section>

        <section id="message-path" aria-labelledby="message-path-heading" className="scroll-mt-20 space-y-6 pb-24">
          <div className="space-y-2">
            <h2 id="message-path-heading" className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Where a message goes
            </h2>
            <p className="max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              Every hop uses HTTPS, and each one decrypts what it receives. The trusted execution
              environment is the one step that keeps your words hidden from the people running it.
              Tacendo isn’t end-to-end encrypted.
            </p>
          </div>
          <MessagePath />
          <Link
            to="/docs"
            search={{ section: 'limits' }}
            className="inline-flex min-h-11 items-center text-sm font-medium text-link underline decoration-link-underline underline-offset-4"
          >
            What we don’t claim
          </Link>
        </section>

        <section aria-labelledby="home-cta-heading" className="pb-24">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl border border-border bg-card p-8 sm:p-10">
            <div className="space-y-2">
              <h2 id="home-cta-heading" className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
                Ask anything. We’ll keep quiet.
              </h2>
              <p className="text-[15px] text-muted-foreground">Sign in with a Solana wallet. No email, no name.</p>
            </div>
            <Link
              to="/chat"
              preload="intent"
              className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
            >
              Start a chat
            </Link>
          </div>
        </section>
      </div>

      <footer className="border-t border-border/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
          <span>Tacendo</span>
          <Link to="/docs" className="transition-colors hover:text-foreground">Security docs</Link>
        </div>
      </footer>
    </main>
  );
}
