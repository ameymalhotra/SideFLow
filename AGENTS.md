# AGENTS.md

Guidance for AI coding agents working in this repository. This is the canonical
agent-facing document; `CLAUDE.md` points here.

## Project overview

**SideFlow** is a two-part system: a Chrome extension that scrapes AI chat conversations (ChatGPT, Gemini, Claude) and a companion Electron desktop app that receives that context and lets users ask follow-up questions via a floating overlay — all running locally.

This is an npm workspaces monorepo at the root. Always install from the repo root:

```bash
npm install
```

## Development commands

### Desktop overlay (Electron + Vite + React)

```bash
cd apps/desktop-overlay
npm run dev          # runs Vite on :5173 and launches Electron against it
npm run build        # tsc + vite build (produces dist/)
npm run dist:mac     # build + electron-builder for macOS
npm run dist:win     # build + electron-builder for Windows
```

### Extension (WXT / Chrome MV3)

```bash
cd apps/extension
npm run dev          # WXT dev mode with hot reload
npm run build        # produces dist/chrome-mv3/ — load this in Chrome
npm run test:server  # minimal mock WebSocket server (does not exercise the extension path)
```

After `npm run build`, load `apps/extension/dist/chrome-mv3` via `chrome://extensions → Load unpacked`.

**Important:** The desktop app and the mock server both bind to `ws://127.0.0.1:9847`. Only one may run at a time. In dev the single-instance lock is skipped, so two Electron instances will fight over the port — whichever wins owns the extension.

## Architecture

### Data flow

```
Browser tab (ChatGPT/Gemini/Claude)
  └─ content.ts (DOM scraper + MutationObserver)
       └─ chrome.runtime.sendMessage → background.ts
            └─ NativeMessagingBridge (com.sideflow.nmh)
                 └─ native-host/sideflow-native-host.js  ← separate Node process
                      └─ WebSocket ws://127.0.0.1:9847
                           └─ extension-bridge.js (Electron main)
                                └─ desktop-state.js store
                                     └─ IPC push → overlayWindow + managerWindow
```

### Electron main process (`apps/desktop-overlay/electron/`)

Plain CommonJS `.js`, **not** TypeScript. This is deliberate: `native-host/sideflow-native-host.js` must be runnable directly off disk by `ELECTRON_RUN_AS_NODE` from `app.asar.unpacked/electron/native-host/`, and `main.js` is loaded by Electron via the `main` field. A build step whose output must land at exactly those paths is the one thing that has already broken packaging once. Type safety comes from `checkJs` + JSDoc, not a migration.

- **`main.js`** — entry point; creates two `BrowserWindow`s, registers IPC handlers, starts the WebSocket bridge, registers Native Messaging hosts on startup.
- **`extension-bridge.js`** — WebSocket server (`startExtensionBridge`); handles auth handshake with bridge token, receives `site_detected`/`chat_update`/`site_left`, updates the store.
- **`desktop-state.js`** — `createDesktopStateStore()`: in-memory + persisted state for providers, models, conversations (scraped), sideflowChats (follow-up Q&A), preferences. Persisted to Electron `userData`. API keys encrypted via `safeStorage` in `desktop-secrets.bin`; bridge token in `bridge-token.json`; orb position in `overlay-state.json`.
- **`llm-inference.js`** — `streamInference()`; also `validateBaseUrl()`, which intentionally rejects non-loopback private/LAN hosts as an SSRF guard.
- **`llm-context.js`** — assembles the LLM message array: system prompt with scraped conversation context + prior SideFlow chat history + new user question.
- **`assistant.js`** — `runAssistantTurn()`: orchestrates context lookup, model selection, inference streaming, and SideFlow chat persistence.
- **`preload.js`** — exposes `window.electronAPI` via `contextBridge` with all IPC channels the renderer needs.
- **`constants.js`** — shared constants for both Electron main and the native host (loaded as plain CommonJS).
- **`register-native-messaging.js`** — writes the `com.sideflow.nmh` manifest into every Chromium browser's `NativeMessagingHosts` directory (Windows: HKCU registry) on every launch.

**Adding an IPC channel requires three edits in lockstep:** `main.js` (handler), `preload.js` (contextBridge wrapper), `src/global.d.ts` (type). A handler with no preload wrapper is dead code.

**Adding a preference requires two edits:** the whitelist in `normalizeState` *and* the whitelist in `setPreferences`. Missing either silently drops the value.

### Two Electron windows, one React app

Both windows load the same Vite build. `src/App.tsx` dispatches to `OverlayApp` or `ManagerApp` based on `?view=overlay|manager` URL param.

- **overlayWindow** — frameless, transparent, always-on-top; renders the draggable orb (collapsed, 72×72) or the chat panel (expanded, 380×488). A global shortcut toggles modes.
- **managerWindow** — standard chrome window (1280×860); settings, model/provider config, conversation list.

State is broadcast from main to both windows via IPC channels: `desktop-state`, `models-state`, `ctx`, `overlay-mode`, `overlay-bounds-changed`.

#### Overlay component structure

- **`OverlayApp.tsx`** — owns overlay mode state, drag, expansion origin, and the IPC wiring. Uses refs (`overlayModeRef`) to read current mode inside stable callbacks; this stale-closure pattern is intentional, so exhaustive-deps lint is advisory here.
- **`components/overlay/OverlayShell.tsx`** — the persistent shell: the orb glyph, the collapsed↔expanded morph, and drag handling. Stays mounted across mode changes so the morph can animate.
- **`components/overlay/PanelContent.tsx`** — the expanded chat UI (header, context picker, message list, composer). Mounts fresh per open, which the prompt-on-open logic depends on.
- **`components/overlay/{ContextPicker,ModelSelector,ThreadSwitcher,MessageBubble}.tsx`** — panel subcomponents.
- **`hooks/useAssistantStream.ts`** — streaming turn state machine (send, cancel, retry, stall watchdog).
- **`hooks/useOverlayDrag.ts`** — pointer-based orb dragging.

#### Manager component structure

- **`ManagerApp.tsx`** — the settings/dashboard shell.
- **`components/manager/{MainAppSidebar,Onboarding,OllamaModelPicker}.tsx`**.

#### Shared UI primitives (`src/components/ui/`)

`Button`, `Input`, `Card`, `StatusDot` bound to the `sf-*` design tokens in `tailwind.config.cjs` and `src/styles/global.css`. **These currently have no consumers** — they landed ahead of the overlay migration that adopts them. Prefer them over new bespoke markup in overlay code and in new settings sections; do not migrate `ManagerApp.tsx`, which uses a deliberately different visual language.

### Extension (`apps/extension/src/`)

- **`entrypoints/background.ts`** — service worker; manages `NativeMessagingBridge` lifecycle, queues messages when disconnected, relays scraper payloads to the desktop, handles extension icon state.
- **`entrypoints/content.ts`** — injected into ChatGPT/Gemini/Claude tabs; picks the right scraper, starts a `MutationObserver`, sends `site_detected` + `chat_update` messages, emits `site_left` on unload.
- **`entrypoints/popup/`** — toolbar popup showing bridge connection status.
- **`lib/native-messaging-bridge.ts`** — `NativeMessagingBridge` class; connects to `com.sideflow.nmh`, exponential backoff reconnect (`[1s, 2s, 5s, 10s, 30s]`). Note MV3 kills the service worker, so the `chrome.alarms` fallback in `background.ts` is the real reconnect mechanism.
- **`lib/scrapers/`** — site-specific scrapers (`chatgpt.ts`, `gemini.ts`, `claude.ts`) all share `base.ts` utilities (`createDOMObserver`, `deduplicateMessagesByContent`). Each exposes `scrape()` → `ScrapedContext` and `observe(callback)` → teardown fn.
- **`lib/sites.ts`** — `CHAT_URL_PATTERNS` and `isSupportedChatUrl()`.

**The supported-site list is duplicated in four places** and must be kept in sync: `wxt.config.ts` (`host_permissions`), `content.ts` (`matches`), `lib/sites.ts`, and `electron/constants.js` (`ALLOWED_WS_SITES`).

### Auth / security

The extension authenticates to the desktop WebSocket with a random 32-byte hex token stored in `bridge-token.json`. The native host reads this file and forwards it as `{ type: "auth", token }`.

The extension ID is fixed by a hardcoded **public** `key` in the WXT manifest so the WebSocket origin allowlist (`allowed-origins.json`) stays stable. Without it, an unpacked extension gets a random ID and native messaging breaks with a misleading "host not found". No private key is needed for unpacked loading. **Do not remove the `key`, and if you change it, regenerate `allowed-origins.json` to match.**

### Supported providers (desktop)

OpenAI, Anthropic, OpenRouter, Gemini, Ollama, Custom. Anthropic uses `ChatAnthropic`; everything else routes through `@langchain/openai`'s `ChatOpenAI` with a configurable `baseURL`. Ollama defaults to `http://127.0.0.1:11434/v1`. `custom` has no default base URL by design — the user must supply one.

## Conventions

- Renderer code is strict TypeScript. Electron main is JS with JSDoc.
- IPC channel names are kebab-case and prefixed by surface: `desktop-*`, `overlay-*`, `models-*`.
- Prefer failing loudly over failing silently. A silent `console.warn; return` in a user-facing path is a bug, not a style choice — the user needs a surfaced status, not a devtools line.
