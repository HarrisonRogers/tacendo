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
    },
  },
  plugins: [
    tanstackStart({ importProtection: { behavior: 'error' } }),
    // The deployment adapter owns runtime differences; routes remain standard Start routes.
    nitro({ preset: 'node-server' }),
    react(),
    tailwindcss(),
  ],
});
