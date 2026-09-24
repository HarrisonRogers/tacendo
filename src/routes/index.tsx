import { createFileRoute } from '@tanstack/react-router';
import ShapeWaves from '../components/ShapeWaves';

export const Route = createFileRoute('/')({
  ssr: true,
  component: Home,
});

function Home() {
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-black text-white">
      <ShapeWaves
        text="Private AI"
        textSize={0.6}
        shapes="mixed"
        cellSize={10}
        dotSize={0.75}
        color="#929292"
        hoverColor="#ffffff"
        backgroundColor="#120f17"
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
        glow={0.35}
        intro
        introDuration={1.6}
        paused={false}
      />
    </main>
  );
}
