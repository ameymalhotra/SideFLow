# SideFlow

**A local desktop companion for ChatGPT, Claude, and Gemini.**

SideFlow captures the context from the AI chat you already have open in your
browser, then lets you ask follow-up questions in a separate desktop overlay
without copy-pasting the thread somewhere else.

Everything runs on your machine. There is no SideFlow server, no account, and no
telemetry — your questions go to whichever model provider you configure, with
your own API key, or to a local model via Ollama and nowhere at all.

MIT licensed. Contributions welcome.

---

## What it does

- Captures conversation context from ChatGPT, Claude, and Gemini.
- Syncs it from the browser extension to the desktop app over a local,
  token-authenticated bridge.
- Lets you ask follow-ups in a floating overlay instead of cluttering the
  original thread.
- Works with OpenAI, Anthropic, OpenRouter, Gemini, Ollama, or any
  OpenAI-compatible endpoint.

## How it works

```
Browser tab → extension → Chrome Native Messaging → local WebSocket → SideFlow Desktop
```

The chain is longer than it looks like it should be, for reasons that are
explained in [docs/architecture.md](docs/architecture.md).

---

## Current status

SideFlow runs from source. There are no signed installers yet, so a downloaded
build would be blocked by Gatekeeper and SmartScreen — running from source is the
supported path, and the instructions below are the whole story.

**Working:** all three sites; the desktop overlay and manager; the native
messaging bridge; local conversation sync; follow-up chat; configurable providers
and models; a scraper regression harness; CI across macOS, Windows, and Linux.

**Not yet:** code signing and notarization, auto-update, a Chrome Web Store
listing, and Firefox support. `docs/` and the issue templates say where each
stands.

---

## Install and run

### Prerequisites

- **Node.js 20.19+** (22 LTS recommended — see `.nvmrc`). Node 18 will not work;
  Vite 8 and Electron 41 both require newer.
- A Chromium-based browser (Chrome, Edge, Brave, Arc, Vivaldi).
- macOS, Windows, or Linux.

You do **not** need Node on your PATH for the bridge to work afterwards — the
native messaging host runs through the app's own bundled Electron runtime.

### 1. Clone and install

```bash
git clone https://github.com/ameymalhotra/SideFlow.git
cd SideFlow
npm install
```

Install from the repo root. This is an npm workspaces monorepo; installing
inside `apps/*` creates a nested `node_modules` that shadows the hoisted one.

### 2. Start the desktop app first

```bash
npm run dev:desktop
```

**Order matters.** On startup the desktop app writes the Native Messaging host
manifest into every installed Chromium browser. Until it has run at least once,
the extension has nothing to connect to.

Follow the onboarding wizard to add an API key and a model. For a fully local
setup, install [Ollama](https://ollama.com), pull a model, and pick it from the
Ollama section — nothing then leaves your machine.

### 3. Build and load the extension

In a second terminal:

```bash
npm run build:extension
```

Then in your browser:

1. Open `chrome://extensions/`
2. Enable **Developer mode**
3. **Load unpacked** → select `apps/extension/dist/chrome-mv3`

### 4. Use it

Open ChatGPT, Claude, or Gemini, then press
<kbd>Ctrl/Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd> (or click the orb) and ask
a follow-up.

---

## Verify it worked

Four things should be true. If any is not, the section links to the fix.

| Check | Expected | If not |
| --- | --- | --- |
| Browser toolbar icon | Green within 60 seconds | [Troubleshooting](docs/troubleshooting.md) |
| Extension popup | "Connected" | The popup names the exact problem; each state has a section in [Troubleshooting](docs/troubleshooting.md) |
| Desktop app → Conversations | Your open chat is listed | [The overlay never shows any conversation](docs/troubleshooting.md#the-overlay-never-shows-any-conversation) |
| Ask a follow-up | The answer refers to the conversation | Check a model is selected in Settings |

The popup's **Copy diagnostics** button collects everything needed for a bug
report and includes nothing from your conversations.

Common first-run snag: if you loaded the extension **before** first launching the
desktop app, Chrome has cached the failure. Reload the extension from
`chrome://extensions` and it will connect.

---

## Documentation

| | |
| --- | --- |
| [Troubleshooting](docs/troubleshooting.md) | Every connection failure state and its fix |
| [Privacy](docs/privacy.md) | What is captured, where it is stored, what leaves your machine |
| [Architecture](docs/architecture.md) | How the pieces fit and why they are shaped that way |
| [Contributing](CONTRIBUTING.md) | Dev setup and the things about this repo that surprise people |
| [Manual QA](docs/manual-qa.md) | The pre-release checklist CI cannot cover |
| [Security](SECURITY.md) | Reporting a vulnerability; what is in and out of scope |

---

## Development

```bash
npm run dev:desktop      # Vite + Electron
npm run dev:extension    # WXT with hot reload

npm run lint             # Biome
npm run typecheck        # renderer, Electron main (checkJs), and extension
npm test                 # Vitest
npm run build            # both apps
```

Packaging (unsigned):

```bash
npm run dist --workspace apps/desktop-overlay
```

A few things are genuinely surprising about this repo — the pinned extension ID,
the four places the supported-site list lives, why `electron/` is CommonJS, and
the exclusive use of port 9847. They are all in
[CONTRIBUTING.md](CONTRIBUTING.md); it is worth five minutes before your first
change.

---

## Tech stack

| Layer | Tech |
| --- | --- |
| Extension | [WXT](https://wxt.dev) (Chrome MV3), TypeScript |
| Desktop | Electron, Vite, React, Tailwind, Framer Motion |
| Bridge | Chrome Native Messaging → local WebSocket (`127.0.0.1:9847`) |
| Models | `@langchain/openai`, `@langchain/anthropic`, Ollama, OpenAI-compatible APIs |
| Scraping | DOM + `MutationObserver`, per-site scrapers with a fixture regression harness |
| Tooling | Biome, Vitest, GitHub Actions |

## Project structure

```text
SideFlow/
├── apps/
│   ├── desktop-overlay/      # Electron desktop app
│   │   ├── electron/         # main process, native host, local bridge (CommonJS)
│   │   ├── src/              # React UI for the overlay + manager
│   │   └── tests/            # main-process unit tests
│   └── extension/            # browser extension
│       ├── src/entrypoints/  # background, content, popup
│       ├── src/lib/          # scrapers, site helpers, native bridge
│       └── tests/            # scraper harness + committed fixtures
├── docs/
└── scripts/                  # version sync, manifest and bundle assertions
```

## Contributing

Good places to start: extension reliability across the supported sites, scraper
fixtures (see `apps/extension/tests/fixtures/CAPTURE.md`), packaging and
installation, cross-browser support, and desktop UX.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first, then open an issue or a PR.

## License

[MIT](LICENSE).
