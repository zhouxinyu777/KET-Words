import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * QA-owned, read-only frontend verification for the v7 UI phase (t27).
 *
 * This config is intentionally separate from the product `vite.config.ts`:
 * `pnpm test` must keep collecting only `src/**`, while this suite is run
 * explicitly with
 *
 *   pnpm exec vitest run --config qa/frontend/vitest.config.ts
 *
 * It uses jsdom + Testing Library and static source/CSS reads only — no
 * Playwright, Chromium, or other browser automation.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['../../src/test/setup.ts'],
    css: true,
    restoreMocks: true,
    include: ['**/*.test.{ts,tsx}'],
    pool: 'threads',
  },
});
