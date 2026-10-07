import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The Convex backend is shared with the iOS app, so it lives at the repo root.
      '@convex': fileURLToPath(new URL('../../convex', import.meta.url)),
    },
    // convex/_generated resolves `convex` from the repo root; keep one copy in the bundle.
    dedupe: ['convex'],
  },
  plugins: [
    tanstackStart({ importProtection: { behavior: 'error' } }),
    // The deployment adapter owns runtime differences; routes remain standard Start routes.
    // No preset: Nitro auto-detects Vercel and falls back to node-server elsewhere.
    nitro(),
    react(),
    tailwindcss(),
  ],
});
