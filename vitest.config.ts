import { defineConfig } from 'vitest/config';

/**
 * Root test config, using Vitest projects so both workspaces run from one
 * `npm test` at the repo root.
 *
 * Three environments, because the code under test genuinely lives in three:
 *
 * - `electron` — Electron main process, CommonJS, Node environment. The store
 *   takes its user-data directory and keychain as parameters, so nothing here
 *   needs an Electron runtime. (Mocking `electron` with `vi.mock` does not work
 *   for these files: they use `require`, which bypasses Vite's aliasing, and
 *   outside Electron the real module exports the binary path as a string.)
 * - `extension` — content scripts and scrapers, jsdom. The scrapers reach for
 *   bare `document`/`window`, so tests swap those globals via the
 *   `withDom` helper rather than relying on a single ambient document.
 * - `renderer` — React/browser utilities from the desktop app, jsdom.
 *
 * There is deliberately no coverage threshold. The load-bearing units are
 * small and well-identified; a percentage gate over several thousand lines of
 * animated React would cost a lot and find almost nothing.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'electron',
          environment: 'node',
          include: ['apps/desktop-overlay/tests/electron/**/*.test.{js,ts}'],
        },
      },
      {
        test: {
          name: 'renderer',
          environment: 'jsdom',
          include: ['apps/desktop-overlay/tests/renderer/**/*.test.{ts,tsx}'],
        },
      },
      {
        test: {
          name: 'extension',
          environment: 'jsdom',
          include: ['apps/extension/tests/**/*.test.ts'],
        },
      },
    ],
  },
});
