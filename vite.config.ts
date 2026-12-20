import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// A relative base keeps the built app portable: it works on GitHub Pages,
// a custom domain, or a plain static file server. Routing uses hash URLs.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // The complete vocabulary dataset ships with the app. It compresses to
    // roughly 170 kB gzipped, so the default 500 kB raw warning is noisy here.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
    restoreMocks: true,
    // Worker threads avoid spawning IPC child processes, which some locked-down
    // Windows setups block. They also keep each test file isolated.
    pool: 'threads',
  },
});
