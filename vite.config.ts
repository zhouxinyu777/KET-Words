import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Development and `vite preview` forward /api to the Express backend. Production
// serves the built app from the backend itself, so requests stay same-origin.
// Set VITE_API_PROXY_TARGET to point at another backend port (e.g. the QA server).
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3001';
const apiProxy = {
  '/api': {
    target: apiProxyTarget,
    changeOrigin: true,
  },
};

// A relative base keeps the built assets portable. Routing uses hash URLs.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: apiProxy,
  },
  preview: {
    proxy: apiProxy,
  },
  build: {
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
    restoreMocks: true,
    // Frontend unit/component tests only. `qa/` holds the independent node:test
    // harness (run through qa/qa.cmd), so Vitest must not collect it.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // Worker threads avoid spawning IPC child processes, which some locked-down
    // Windows setups block. They also keep each test file isolated.
    pool: 'threads',
  },
});
