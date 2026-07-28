# Architecture

SideFlow is two applications connected by a deliberately awkward chain of
processes. This document explains the shape and, more usefully, why it is that
shape — most of the surprising parts are forced by browser security rules rather
than chosen.

## Data flow

```
Browser tab (ChatGPT / Claude / Gemini)
  │
  │  content.ts — DOM scraper + MutationObserver
  ▼
background.ts (MV3 service worker)
  │
  │  chrome.runtime.connectNative('com.sideflow.nmh')
  ▼
sideflow-native-host.js          ← separate Node process, spawned by the browser
  │
  │  WebSocket ws://127.0.0.1:9847  (token-authenticated)
  ▼
extension-bridge.js (Electron main)
  │
  ▼
desktop-state.js  ──IPC──▶  overlayWindow + managerWindow (React)
```

## Why the chain is this long

The obvious design — extension opens a WebSocket straight to the desktop app —
does not survive contact with Chrome.

**Manifest V3 service workers cannot hold a long-lived WebSocket.** They are
suspended aggressively, and a socket dies with them. Native Messaging is the
supported way for an extension to talk to a local program, so that is the
transport.

**But a Native Messaging host is spawned by the browser and speaks only stdio.**
It cannot be the desktop app: the browser would own that process's lifetime and
launch a second copy per browser profile. So the host is a thin relay that
translates stdio frames to a WebSocket the already-running desktop app is
listening on.

Consequences worth knowing before changing anything:

- **The service worker is not reliably alive.** `setTimeout`-based reconnect is
  best-effort; `chrome.alarms` is the mechanism that actually works, which is why
  worst-case reconnection can take up to a minute.
- **Chrome's native-messaging limits are asymmetric** — roughly 4 GB
  extension→host, but **1 MB** host→extension. Exceeding the latter kills the
  port with no useful error.
- **A port is not a connection.** `connectNative` returns a live-looking Port
  before anything has been verified. The only trustworthy signal that data is
  flowing is `bridge_ready`, which the host sends after the WebSocket
  authenticates.

## Processes

| Process | Lifetime | Language |
| --- | --- | --- |
| Content script | Per chat tab | TypeScript, bundled by WXT |
| Service worker | Suspended aggressively by Chrome | TypeScript |
| Native host | Spawned and killed by the browser | CommonJS, run by the app's bundled Electron |
| Electron main | User-controlled, lives in the tray | CommonJS |
| Renderer ×2 | With their windows | TypeScript + React |

The native host runs through the desktop app's **bundled Electron binary** in
`ELECTRON_RUN_AS_NODE` mode. That is why SideFlow does not require Node on the
user's PATH: a downloaded build ships its own runtime.

## Why `electron/` is plain CommonJS JavaScript

This looks like an oversight. It is not.

`native-host/sideflow-native-host.js` must be runnable **directly off disk**, by
absolute path, from `app.asar.unpacked/electron/native-host/`. The path is
derived at runtime by `register-native-messaging.js`, written into a manifest the
browser reads, and hardcoded in `package.json`'s `asarUnpack`. Introducing a
build step means its *output* has to land at exactly those paths in both dev and
packaged builds. This code path has already broken packaging once.

`main.js` is Electron's entry point and has the same constraint.

Type safety comes from `checkJs` + JSDoc via `tsconfig.electron.json`, which
covers the same ground for this code. Please do not migrate it to TypeScript.

## Security boundaries

**The WebSocket** is bound to loopback and guarded by two independent checks:

1. A 256-bit token from `bridge-token.json` (mode `0600`), which the native host
   reads off disk and presents. There is no pairing UI because the filesystem
   *is* the shared secret.
2. An origin allowlist containing exactly one extension ID.

The origin check is matched on the **parsed hostname**, not a string prefix — a
prefix test against `http://localhost` also accepts `http://localhost.evil.com`,
which is an ordinary registerable domain.

**The renderer** runs with `contextIsolation: true`, `nodeIntegration: false`,
and a real CSP. Every capability it has is an explicit channel in `preload.js`,
and every IPC handler checks the sender is one of SideFlow's own windows.

**API keys** are encrypted with the OS keychain via `safeStorage` and never
appear in the state broadcast to renderers. If the keychain is unavailable, the
key is not stored — there is no plaintext fallback.

**Conversation transcripts are stored unencrypted.** See
[privacy.md](privacy.md); this is a documented trade-off, not an oversight.

## State

`desktop-state.js` is the single source of truth. It is an in-memory object
persisted to `desktop-state.json`.

Two invariants matter:

- **Everything read from disk goes through `normalizeState`.** The file is
  user-editable and survives across versions, so normalization is what stands
  between hand-edited JSON and the rest of the app. It whitelists keys — unknown
  ones are dropped.
- **Writes are debounced and atomic.** The store is written on every extension
  ping and every chat update; doing that synchronously and unbuffered stuttered
  the UI. It is written to a temp file and renamed, because `readJSON` falls back
  to defaults on a parse error — so a torn write would not degrade, it would
  silently discard everything.

## Two windows, one React app

Both windows load the same Vite bundle and dispatch on a `?view=` parameter.

- **overlayWindow** — frameless, transparent, always-on-top, `skipTaskbar`. The
  orb and chat panel.
- **managerWindow** — an ordinary window. Settings, providers, conversations.

Because the overlay is `skipTaskbar` and frameless, it cannot be the app's only
window: there would be nothing to click and no menu bar. That is why the tray
exists, and why `window-all-closed` deliberately does not quit.

**The main process owns the overlay's geometry.** The renderer only animates. An
earlier design had main flip a mode flag and wait for the renderer to echo back
before resizing; if the renderer swallowed that message the two disagreed
permanently.

## Scrapers

Each site has a scraper exposing `scrape()` and `observe()`. They share
`base.ts`.

The governing rule: **a wrong scrape is worse than no scrape.** Captured text is
handed to the model as the user's conversation, so an over-broad selector that
catches page chrome produces a confidently wrong answer that the user blames the
model for.

So each scraper has one stable primary selector and one carefully-chosen
fallback, and reports `scrapeQuality`. A fallback match tells the UI to warn.
Broad `[class*="..."]` selectors are not an acceptable way to "catch more cases".

See `apps/extension/tests/fixtures/CAPTURE.md` for the regression harness.

## Things that must be edited together

Enforced by tests where possible, listed here where not:

| Change | Files |
| --- | --- |
| New IPC channel | `main.js` handler, `preload.js` wrapper, `global.d.ts` type |
| New preference | `normalizeState` whitelist **and** `setPreferences` whitelist |
| New supported site | `wxt.config.ts`, `content.ts`, `sites.ts`, `constants.js` |
| Extension `key` | `wxt.config.ts` **and** `allowed-origins.json` |

The last two are asserted by `npm test` and `npm run check:manifest`.
