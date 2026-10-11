import { fileURLToPath } from 'node:url';
import posthog from '@posthog/rollup-plugin';
import { defineConfig, loadEnv } from 'vite';
import { devtools } from '@tanstack/devtools-vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  process.env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };

  return {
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
      // Must come first; strips the devtools from production builds.
      devtools(),
      tanstackStart({ importProtection: { behavior: 'error' } }),
      // The deployment adapter owns runtime differences; routes remain standard Start routes.
      // No preset: Nitro auto-detects Vercel and falls back to node-server elsewhere.
      nitro(),
      react(),
      tailwindcss(),
      posthog({
        personalApiKey: process.env.POSTHOG_API_KEY!,
        projectId: process.env.POSTHOG_PROJECT_ID,
        host: process.env.POSTHOG_HOST,
        sourcemaps: {
          enabled: true,
          deleteAfterUpload: true,
        },
      }),
    ],
  };
});
