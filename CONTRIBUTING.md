# Contributing to SideFlow

Thanks for helping out. This document covers getting a working dev environment,
the things about this repo that are surprising, and what a good PR looks like.

## Prerequisites

- **Node.js 20.19+** (22 LTS recommended — see `.nvmrc`). Vite 8 and Electron 41
  will not run on Node 18.
- npm 10+ (ships with Node 20/22).
- A Chromium-based browser (Chrome, Edge, Brave, Arc, Vivaldi) for the extension.

## Setup

This is an npm workspaces monorepo. **Always install from the repo root** — a
`npm install` inside `apps/*` will produce a nested `node_modules` that shadows
the hoisted one and cause confusing resolution failures.

```bash
git clone https://github.com/ameymalhotra/SideFlow.git
cd SideFlow
npm install
```

Then, in two terminals:

```bash
npm run dev:desktop      # terminal 1 — Vite on :5173 + Electron
npm run dev:extension    # terminal 2 — WXT dev build with hot reload
```

Load the extension via `chrome://extensions` → Developer mode → **Load unpacked**
→ `apps/extension/.output/chrome-mv3-dev` (dev) or `apps/extension/dist/chrome-mv3`
(after `npm run build:extension`).

**Order matters on a first run.** The desktop app writes the Native Messaging
host manifest on startup, so it must have launched at least once before the
extension can connect. If you loaded the extension first, reload it from
`chrome://extensions` after starting the desktop app.

## Things that will surprise you

### Dev and installed builds keep separate data

A dev run stores its data in `sideflow-desktop-dev`; an installed build uses
`sideflow-desktop`.

They used to share one directory, because Electron derives the path from
package.json's `name` and electron-builder's `productName` only reaches
Info.plist. That meant installing a build silently inherited whatever dev had
left behind — skipping first-run onboarding entirely — and a "clear all data" in
dev wiped real data.

The native host runs in its own process and cannot ask Electron where the data
lives, so the launcher passes it `--sideflow-user-data=<dir>`. Whichever app
launched most recently rewrites that launcher, and therefore owns the extension
bridge. That part is unavoidable: there is one native host name and one port.
**If the extension is talking to the wrong build, relaunch the one you want.**

To test first-run onboarding, move `sideflow-desktop-dev` aside rather than
deleting it.

### Two ports are fixed

**5173** is the Vite dev server, pinned with `strictPort` because Electron loads
that URL directly — a silent fallback to 5174 would open a blank window. If an
unrelated project is already using it, `npm run dev:desktop` fails immediately;
see [docs/troubleshooting.md](docs/troubleshooting.md#port-5173-in-use).

### Port 9847 is exclusive

The desktop app, and `npm run mock:desktop --workspace apps/extension`, both bind
`ws://127.0.0.1:9847`. Only one may run at a time.

Worse: in development the Electron single-instance lock is skipped, so **two dev
instances will fight over the port**, and whichever wins owns the extension.
They also share one `bridge-token.json`. If the extension is connected to a
desktop app you didn't expect, this is why. Quit all instances and start one.

### The extension ID is pinned on purpose

`apps/extension/wxt.config.ts` hardcodes a `key` so the unpacked extension always
gets ID `mjciggeibjlglhiamfclofgcmgmjpbee`. The desktop's
`electron/native-host/allowed-origins.json` allowlists exactly that ID.

This key is a **public** key. No private key is needed and nothing is missing.
If you remove or change it, native messaging breaks for everyone with Chrome's
misleading "Specified native messaging host not found" — and you must regenerate
`allowed-origins.json` to match. CI asserts these two stay in sync.

### The supported-site list lives in four places

`wxt.config.ts` (`host_permissions`), `src/entrypoints/content.ts` (`matches`),
`src/lib/sites.ts`, and `apps/desktop-overlay/electron/constants.js`
(`ALLOWED_WS_SITES`). Adding a site means editing all four. CI checks the built
manifest against `sites.ts`, but the other pairings are still on you.

### `electron/` is plain CommonJS JavaScript, deliberately

`electron/native-host/sideflow-native-host.js` must be runnable directly off disk
from `app.asar.unpacked/`, and `main.js` is Electron's entry point. Adding a
build step whose output has to land at exactly those paths has already broken
packaging once. Type safety comes from `checkJs` + JSDoc via
`tsconfig.electron.json`. Please don't migrate it to TypeScript.

### Adding an IPC channel is a three-file change

`electron/main.js` (handler) → `electron/preload.js` (contextBridge wrapper) →
`src/global.d.ts` (type). A handler with no preload wrapper is dead code that
nothing will flag.

Similarly, **adding a preference is a two-place change**: the whitelist in
`normalizeState` *and* the one in `setPreferences`. Miss either and the value is
silently dropped.

## Before you open a PR

```bash
npm run lint         # Biome — check formatting and lint rules
npm run typecheck    # all three TypeScript projects
npm test             # Vitest
```

`npm run lint:fix` and `npm run format` will fix most style complaints
automatically.

## Scraper changes

Site scrapers are the most fragile part of SideFlow and the most likely thing to
break without anyone noticing. Two rules:

1. **A wrong scrape is worse than no scrape.** Do not add broad
   `[class*="..."]` selectors to "catch more cases" — they match page chrome and
   that garbage is fed to the model as the user's conversation. If the primary
   selector misses, report it via `scrapeQuality` and let the UI say so.
2. **Changes to a scraper need a fixture.** See
   `apps/extension/tests/fixtures/CAPTURE.md`. Capture from a **throwaway
   conversation with scripted content** — never one containing real personal
   data. A fixture with real content in it is a blocker.

## Commits and PRs

- Conventional commit prefixes (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`).
  Scope them where useful: `fix(overlay):`, `feat(manager):`.
- Keep PRs scoped to one concern and say what the user-facing impact is.
- If you change the install or run flow, update `README.md` and
  `docs/manual-qa.md` in the same PR.

## Manual QA

CI cannot test the tray, global shortcut registration, clipboard behavior, or
native-host registration. If your change touches any of those, walk
`docs/manual-qa.md` on at least your own OS and say which one in the PR.
