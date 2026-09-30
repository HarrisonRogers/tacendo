import { useRef, useState } from 'react';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import ShapeWaves from '../components/effects/shapeWaves';
import { useTheme } from '../components/theme/themeProvider';
import { canvasColors } from '../lib/theme';

export const Route = createFileRoute('/')({
  ssr: true,
  component: Home,
});

function Home() {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  const navigatingRef = useRef(false);
  const { resolvedTheme } = useTheme();
  // The canvas can't read CSS variables, so it gets the theme's colors directly.
  const colors = canvasColors[resolvedTheme];

  const openChat = () => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    void router.navigate({ to: '/chat' });
  };

  return (
    <main aria-busy={exiting} className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-background text-foreground">
      <ShapeWaves
        // The server renders the dark colors before the theme is known, so the
        // backdrop follows the CSS token to avoid a flash in light mode.
        className="bg-background!"
        text="Private AI"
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
        intro
        introDuration={1.6}
        exiting={exiting}
        onExitComplete={openChat}
        paused={false}
      />
      <Link
        to="/chat"
        preload="intent"
        aria-disabled={exiting}
        onClick={event => {
          // Keep native new-tab/window behavior for modified clicks.
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          if (exiting) return;
          setExiting(true);
          void router.preloadRoute({ to: '/chat' }).catch(() => {});
        }}
        className={`absolute bottom-12 rounded-full border border-input bg-foreground/10 px-6 py-3 text-sm font-medium backdrop-blur-md transition-[opacity,transform,background-color] duration-300 hover:bg-foreground/20 motion-reduce:transition-none ${exiting ? 'translate-y-2 opacity-0' : 'translate-y-0 opacity-100'}`}
      >
        Start a chat
      </Link>
      {exiting && <span role="status" className="sr-only">Opening chat…</span>}
    </main>
  );
}
