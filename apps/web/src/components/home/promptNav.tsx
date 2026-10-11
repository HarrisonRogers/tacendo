import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type RefObject,
} from 'react';
import { useForm } from '@tanstack/react-form';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUp02Icon } from '@hugeicons/core-free-icons';
import { Link } from '@tanstack/react-router';
import {
  clamp,
  easeInOut,
  mix,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { z } from 'zod';
import TacendoMark from '../ui/tacendoMark';

// The hero stacks the wordmark over the prompt and centers the two together.
// The wordmark's height is the height of its glyphs, sized so it fits the width.
export const HERO_WORDMARK_HEIGHT = 'min(36dvh, 16vw)';
export const HERO_GAP = '4rem';
export const HERO_HEIGHT = 56;
// Where the prompt starts in that stack, for the bar to use until the anchor is measured.
const HERO_PROMPT_TOP = `calc(50dvh + (${HERO_WORDMARK_HEIGHT} + ${HERO_GAP} - ${HERO_HEIGHT}px) / 2)`;

const HERO_MAX_WIDTH = 800;
const NAV_TOP = 24;
const NAV_HEIGHT = 48;
const NAV_MAX_WIDTH = 900;
/** Where the docked navbar ends, from the top of the viewport. */
export const NAV_BOTTOM = NAV_TOP + NAV_HEIGHT;
const GUTTER = 16;
// Share of the scroll to the docked position that the bar rides with the page
// before it starts to morph.
const MORPH_DELAY = 0.15;
// Phones get a hero prompt that scrolls with the page and a separate navbar that
// fades in once it's gone. A fixed bar steered by the scroll lags behind the
// page's native scrolling there, so it can't ride and morph without glitching.
const COMPACT_QUERY = '(max-width: 639.98px)';

function subscribeToCompact(onChange: () => void) {
  const query = window.matchMedia(COMPACT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

// The server renders the full layout. Both start in the same place, so switching
// after hydration doesn't move anything.
function useCompactLayout() {
  return useSyncExternalStore(
    subscribeToCompact,
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false,
  );
}

const heroPromptSchema = z.object({ prompt: z.string() });

// Shown under the hero prompt. Hovering one previews its prompt as the input's
// placeholder, and clicking fills the input with it.
const SUGGESTIONS = [
  {
    label: 'How Tacendo keeps chats private',
    prompt: 'How does Tacendo keep my conversations private?',
  },
  {
    label: 'Tacendo vs other AI chats',
    prompt: 'How is Tacendo different from ChatGPT and other AI chat apps?',
  },
  {
    label: 'Draft a tough message',
    prompt:
      'Help me write a calm, honest message to my manager about feeling burned out.',
  },
  {
    label: 'Plan a budget',
    prompt: 'Help me build a monthly budget to pay off my credit card debt.',
  },
];

const NAV_LINKS = [
  { href: '#how-it-works', label: 'How it works' },
];

/**
 * Whether a link click would open in the same tab, so the page can play its exit
 * before navigating. Modified and middle clicks are left to the browser.
 */
export function isPlainClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

type PromptNavProps = {
  /** An element in the hero that marks where the prompt starts. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Receives the bar itself, so the backdrop can wrap around it. */
  barRef?: RefObject<HTMLDivElement | null>;
  /** Fades the bar in; until then it's hidden and inert. */
  revealed: boolean;
  exiting: boolean;
  /** Called with the trimmed prompt, which may be empty. */
  onSubmit: (prompt: string) => void;
};

// A hero prompt that, as the page scrolls, rises and morphs into a docked navbar.
// The backdrop stays behind the page and wraps around the bar, so the bar has no
// surface of its own and blends in like the wordmark. On phones the prompt stays
// in the hero and the navbar fades in separately once it's scrolled past.
export default function PromptNav({
  anchorRef,
  barRef,
  revealed,
  exiting,
  onSubmit,
}: PromptNavProps) {
  const reduceMotion = useReducedMotion();
  const compact = useCompactLayout();
  const inputRef = useRef<HTMLInputElement>(null);
  const focusOnUndock = useRef(false);
  // The suggestion being hovered or focused, shown as the placeholder.
  const [previewPrompt, setPreviewPrompt] = useState<string | null>(null);
  const { scrollY } = useScroll();
  const anchorTop = useMotionValue(0);
  const viewportWidth = useMotionValue(0);
  // Until measured, CSS places the bar in the hero so the server render matches.
  const [measured, setMeasured] = useState(false);
  const [docked, setDocked] = useState(false);
  // The corner items belong to the intro, so they go once the bar starts to morph.
  const [cornersHidden, setCornersHidden] = useState(false);
  // In the compact layout, whether the hero prompt has scrolled up past the navbar.
  const [pastPrompt, setPastPrompt] = useState(false);

  const form = useForm({
    defaultValues: { prompt: '' },
    validators: { onSubmit: heroPromptSchema },
    onSubmit: ({ value }) => onSubmit(value.prompt.trim()),
  });

  // Safari reports a negative scroll while rubber-banding past the top; treat
  // that as the top so the bar never dips below where it started.
  const scrolled = useTransform(() => Math.max(0, scrollY.get()));
  const target = useTransform(() => {
    const distance = Math.max(1, anchorTop.get() - NAV_TOP);
    const start = distance * MORPH_DELAY;
    return clamp(0, 1, (scrolled.get() - start) / (distance - start));
  });
  // The spring makes the bar trail the scroll a little on the way down, which
  // reads as a glide. On the way up the exact value is lower, so the bar tracks
  // the page and lands on its start as the page reaches the top, rather than
  // lagging behind and dropping into place afterwards.
  const smoothed = useSpring(target, {
    stiffness: 160,
    damping: 28,
    mass: 0.8,
  });
  const progress = useTransform(() => {
    const exact = target.get();
    const soft = smoothed.get();
    return easeInOut(reduceMotion ? exact : Math.min(exact, soft));
  });

  // Rides with the page, then eases into the docked position. It stays between
  // the docked position and where it started.
  const top = useTransform(() =>
    clamp(
      NAV_TOP,
      Math.max(NAV_TOP, anchorTop.get()),
      mix(anchorTop.get() - scrolled.get(), NAV_TOP, progress.get()),
    ),
  );
  const width = useTransform(() => {
    const available = viewportWidth.get() - GUTTER * 2;
    return mix(
      Math.min(HERO_MAX_WIDTH, available),
      Math.min(NAV_MAX_WIDTH, available),
      progress.get(),
    );
  });
  const height = useTransform(progress, [0, 1], [HERO_HEIGHT, NAV_HEIGHT]);
  const heroOpacity = useTransform(progress, [0, 0.4], [1, 0]);
  const navOpacity = useTransform(progress, [0.35, 1], [0, 1]);
  const promptGone = useTransform(
    () => scrolled.get() > anchorTop.get() + HERO_HEIGHT - NAV_TOP,
  );

  useMotionValueEvent(progress, 'change', (value) => {
    setDocked(value > 0.5);
    setCornersHidden(value > 0);
  });
  useMotionValueEvent(promptGone, 'change', setPastPrompt);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const measure = () => {
      anchorTop.set(anchor.getBoundingClientRect().top + window.scrollY);
      // Excludes the scrollbar, matching the box a fixed element is laid out in.
      viewportWidth.set(document.documentElement.clientWidth);
      setMeasured(true);
      setDocked(progress.get() > 0.5);
      setCornersHidden(progress.get() > 0);
      setPastPrompt(promptGone.get());
    };
    measure();
    // The hero follows the dynamic viewport height, which changes as mobile
    // browser chrome shows and hides. The hero is the anchor's nearest
    // positioned ancestor, so it's the anchor's offset parent.
    const observer = new ResizeObserver(measure);
    if (anchor.offsetParent) observer.observe(anchor.offsetParent);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [anchorRef, anchorTop, viewportWidth, progress, promptGone]);

  // The bar is fixed, so it can't follow the page's rubber-band bounce. Turn
  // the bounce off here so the page can't pull away from it.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'none';
    return () => {
      root.style.overscrollBehaviorY = previous;
    };
  }, []);

  // Whether the navbar is showing in place of the hero prompt.
  const navShown = compact ? pastPrompt : docked;

  // The hero input is inert while the navbar shows, so focus waits until it's back.
  useEffect(() => {
    if (navShown || !focusOnUndock.current) return;
    focusOnUndock.current = false;
    inputRef.current?.focus({ preventScroll: true });
  }, [navShown]);

  const applySuggestion = (prompt: string) => {
    setPreviewPrompt(null);
    form.setFieldValue('prompt', prompt);
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    // Puts the caret after the prompt once the new value has rendered.
    requestAnimationFrame(() =>
      input.setSelectionRange(prompt.length, prompt.length),
    );
  };

  // The links fade out like a submitted prompt rather than cutting straight to chat.
  const startFromLink = (
    event: MouseEvent<HTMLAnchorElement>,
    draft: string,
  ) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    onSubmit(draft);
  };

  const returnToPrompt = () => {
    focusOnUndock.current = true;
    // Smooth unless reduced motion is on, via the scroll-behavior on <html>.
    window.scrollTo({ top: 0 });
  };

  // The outer layer fades in with the intro, and the inner one fades on scroll, so
  // coming back to the top doesn't wait on the intro's delay. In the compact layout
  // they scroll away with the hero instead.
  const cornerRevealClass = `${compact ? 'absolute' : 'fixed'} z-40 flex items-center transition-[opacity,translate] motion-reduce:transition-none ${
    exiting
      ? 'pointer-events-none opacity-0 duration-300'
      : revealed
        ? 'translate-y-0 opacity-100 delay-1300 duration-700 ease-out'
        : 'pointer-events-none -translate-y-2 opacity-0'
  }`;
  const cornersGone = cornersHidden && !compact;
  const cornerHideClass = cornersGone
    ? 'pointer-events-none opacity-0'
    : 'opacity-100';
  const cornersInert = cornersGone || exiting || !revealed;
  const barRevealClass = `transition-[opacity,translate] motion-reduce:transition-none ${
    exiting
      ? 'pointer-events-none opacity-0 duration-300'
      : revealed
        ? // Delayed to land as the background's intro finishes.
          'translate-y-0 opacity-100 delay-1300 duration-700 ease-out'
        : 'pointer-events-none translate-y-3 opacity-0'
  }`;
  const heroWidth = `min(${HERO_MAX_WIDTH}px, 100% - ${GUTTER * 2}px)`;

  const heroForm = (
    <motion.form
      style={{ opacity: compact ? 1 : heroOpacity }}
      inert={navShown || exiting || !revealed}
      className="absolute inset-0 flex items-center gap-2 pr-2 pl-6"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="prompt">
        {(field) => (
          <input
            ref={inputRef}
            id="home-prompt"
            name={field.name}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            placeholder={previewPrompt ?? 'Ask anything…'}
            aria-label="Message"
            autoComplete="off"
            enterKeyHint="send"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/75 [@media(pointer:coarse)]:text-base"
          />
        )}
      </form.Field>
      <form.Subscribe
        selector={(state) => state.values.prompt.trim().length > 0}
      >
        {(hasText) => (
          <button
            type="submit"
            aria-label={hasText ? 'Continue in chat' : 'Start chatting'}
            className={`grid size-10 shrink-0 place-items-center rounded-full outline-none transition-colors duration-200 motion-reduce:transition-none ${hasText ? 'bg-primary text-primary-foreground hover:bg-primary/85' : 'bg-foreground/5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground'}`}
          >
            <HugeiconsIcon icon={ArrowUp02Icon} size={18} strokeWidth={2} />
          </button>
        )}
      </form.Subscribe>
    </motion.form>
  );

  const navItems = (
    <>
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0 })}
        aria-label="Tacendo, back to top"
        className={`flex shrink-0 items-center gap-2 rounded-full py-1 font-heading text-lg font-medium tracking-tight outline-none focus-visible:bg-foreground/10 ${compact ? 'px-2' : 'pr-3 pl-2'}`}
      >
        <TacendoMark />
        {/* Phones show just the mark, leaving room for the prompt pill. */}
        {!compact && 'Tacendo'}
      </button>
      <form.Subscribe selector={(state) => state.values.prompt.trim()}>
        {(draft) => (
          <button
            type="button"
            onClick={returnToPrompt}
            aria-label={draft ? `Edit message: ${draft}` : 'Ask anything'}
            className="flex h-8 max-w-44 min-w-0 shrink items-center gap-1.5 rounded-full border border-border bg-foreground/5 pr-1 pl-3 outline-none transition-colors hover:bg-foreground/10 focus-visible:bg-foreground/10 motion-reduce:transition-none"
          >
            <span
              className={`truncate text-[12px] ${draft ? 'text-foreground' : 'text-muted-foreground'}`}
            >
              {draft || 'Ask anything…'}
            </span>
            <span
              className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/5 text-muted-foreground"
              aria-hidden="true"
            >
              <HugeiconsIcon icon={ArrowUp02Icon} size={12} strokeWidth={2.25} />
            </span>
          </button>
        )}
      </form.Subscribe>
      <div className="hidden flex-1 items-center justify-center md:flex">
        {NAV_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="rounded-full px-3 py-1 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground motion-reduce:transition-none"
          >
            {link.label}
          </a>
        ))}
        <Link
          to="/docs"
          className="rounded-full px-3 py-1 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground motion-reduce:transition-none"
        >
          Docs
        </Link>
      </div>
      <div className="flex-1 md:hidden" />
      <form.Subscribe selector={(state) => state.values.prompt.trim()}>
        {(draft) => (
          <Link
            to="/chat"
            search={draft ? { prompt: draft } : {}}
            preload="intent"
            onClick={(event) => startFromLink(event, draft)}
            className="inline-flex h-9 shrink-0 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
          >
            Start chatting
          </Link>
        )}
      </form.Subscribe>
    </>
  );

  return (
    <>
      <div
        inert={cornersInert}
        className={`${cornerRevealClass} left-4 sm:left-6`}
        style={{ top: NAV_TOP, height: NAV_HEIGHT }}
      >
        <span
          className={`flex transition-opacity duration-300 motion-reduce:transition-none ${cornerHideClass}`}
        >
          <TacendoMark className="size-9" />
        </span>
      </div>
      <div
        inert={cornersInert}
        className={`${cornerRevealClass} right-4 sm:right-6`}
        style={{ top: NAV_TOP, height: NAV_HEIGHT }}
      >
        <form.Subscribe selector={(state) => state.values.prompt.trim()}>
          {(draft) => (
            <Link
              to="/chat"
              search={draft ? { prompt: draft } : {}}
              preload="intent"
              onClick={(event) => startFromLink(event, draft)}
              className={`inline-flex h-9 shrink-0 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground outline-none hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-[opacity,background-color] duration-300 motion-reduce:transition-none ${cornerHideClass}`}
            >
              Start chatting
            </Link>
          )}
        </form.Subscribe>
      </div>
      {compact ? (
        // The wrapper takes no space, so the backdrop only clears holes around the
        // marked prompt and navbar.
        <div ref={barRef} className="contents">
          {/* Positioned in the page rather than the viewport, so it scrolls natively.
              The page starts at the top of the document, so the anchor's page
              offset doubles as its offset in here. */}
          <motion.div
            data-cutout
            className={`absolute inset-x-0 z-40 mx-auto rounded-full ${barRevealClass}`}
            style={{
              top: measured ? anchorTop : HERO_PROMPT_TOP,
              width: heroWidth,
              height: HERO_HEIGHT,
            }}
          >
            <div className="absolute inset-0 overflow-hidden rounded-full">
              {heroForm}
            </div>
          </motion.div>
          <nav
            aria-label="Main"
            data-cutout
            inert={!pastPrompt || exiting || !revealed}
            className={`fixed inset-x-0 z-40 mx-auto flex items-center gap-1.5 rounded-full px-2 transition-opacity duration-300 motion-reduce:transition-none ${
              pastPrompt && !exiting && revealed
                ? 'opacity-100'
                : 'pointer-events-none opacity-0'
            }`}
            style={{
              top: NAV_TOP,
              width: `min(${NAV_MAX_WIDTH}px, 100% - ${GUTTER * 2}px)`,
              height: NAV_HEIGHT,
            }}
          >
            {navItems}
          </nav>
        </div>
      ) : (
        <motion.div
          ref={barRef}
          className={`fixed inset-x-0 z-40 mx-auto rounded-full ${barRevealClass}`}
          style={
            measured
              ? { top, width, height }
              : { top: HERO_PROMPT_TOP, width: heroWidth, height: HERO_HEIGHT }
          }
        >
          <div className="absolute inset-0 overflow-hidden rounded-full">
            {heroForm}
            <motion.nav
              aria-label="Main"
              style={{ opacity: navOpacity }}
              inert={!docked || exiting || !revealed}
              className="absolute inset-0 flex items-center gap-1.5 px-2"
            >
              {navItems}
            </motion.nav>
          </div>

          <motion.ul
            aria-label="Example prompts"
            style={{ opacity: heroOpacity }}
            inert={docked || exiting || !revealed}
            // Left out on phones, where they'd crowd the hero.
            className="absolute inset-x-0 top-full mt-5 hidden flex-wrap justify-center gap-x-4 gap-y-3 px-2 sm:flex"
          >
            {SUGGESTIONS.map((suggestion) => (
              <li key={suggestion.label}>
                {/* Marked so the backdrop clears a hole around each one, like the bar. */}
                <button
                  type="button"
                  data-cutout
                  onPointerEnter={() => setPreviewPrompt(suggestion.prompt)}
                  onPointerLeave={() => setPreviewPrompt(null)}
                  onFocus={() => setPreviewPrompt(suggestion.prompt)}
                  onBlur={() => setPreviewPrompt(null)}
                  onClick={() => applySuggestion(suggestion.prompt)}
                  className="inline-flex h-8 items-center rounded-full px-3 text-[13px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground motion-reduce:transition-none [@media(pointer:coarse)]:h-9"
                >
                  {suggestion.label}
                </button>
              </li>
            ))}
          </motion.ul>
        </motion.div>
      )}
    </>
  );
}
