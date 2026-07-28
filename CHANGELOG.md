# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed — things that were broken

- **On Windows and Linux, closing the manager window made settings permanently
  unreachable and the app impossible to quit.** There is now a system tray and an
  application menu, and the window recreates itself on demand.
- **Paste did not work in any input in the app**, including the API key field.
  Electron binds the clipboard accelerators through menu roles, and there was no
  menu.
- **The Custom provider was unusable and Ollama could not be pointed at another
  host.** A base URL could only be saved alongside an API key, which neither
  provider needs. Saving a key also silently erased a previously stored base URL.
- **Queued conversation updates were lost permanently** whenever the desktop app
  was not running: the extension flushed its queue into a native-messaging port
  that had not been verified and was about to die.
- **The extension popup never updated.** It asked for status once at load, so it
  kept reporting the bridge as unavailable after the desktop app had connected.
- **A stale or missing pairing token caused a one-second retry loop forever**,
  logging an error on every pass.
- **Frames between 1MB and 2MB from the native host killed the port**, because
  outbound frames were checked against the WebSocket limit rather than Chrome's
  much smaller host-to-extension limit.
- **The WebSocket origin check could be bypassed** by any domain beginning with
  `localhost` or `127.0.0.1`, such as `localhost.evil.com`.
- **A crash during a state write discarded every conversation, model and
  provider**, because the write was not atomic and a torn file silently fell
  back to defaults.
- **Gemini scraped the titles of other conversations** out of the sidebar as
  though they were messages, and captured every assistant message twice.
- **Claude silently deleted repeated short replies** such as a second "Yes.",
  removing real messages from the model's context.
- **A question sent right after switching context was answered against the
  previous conversation.**
- **When the OS keychain was unavailable the API key was silently not saved** —
  the field cleared and the provider still read "Missing".

### Added

- System tray, application menu, and a configurable global shortcut. The default
  is no longer Ctrl+Q, which is the conventional Quit accelerator on Windows and
  Linux and was being taken system-wide.
- Assistant settings: custom system prompt, temperature, and context sizing.
- Data control: export everything or settings-only, open the data folder, clear
  all data, and replay setup.
- A per-provider test-connection button.
- `scrapeQuality`, so a degraded capture warns in the overlay instead of feeding
  partial context to the model silently.
- A scraper regression harness: committed HTML fixtures, a DevTools capture
  script, golden snapshots, redesign-resilient invariants, and negative fixtures.
- An extension options page (per-site toggles, debug logging, diagnostics) and
  "Copy diagnostics" in the popup.
- 229 tests, CI across macOS/Windows/Linux, Biome, and build-time assertions on
  the extension manifest and bundle size.
- `docs/`: troubleshooting, privacy, architecture, and a manual QA checklist.
- Repository governance: CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR
  templates, Dependabot.

### Changed

- The packaged app is 49MB rather than 85MB; renderer-only libraries were being
  shipped twice.
- State writes are debounced, compact and atomic. They previously ran
  synchronously on the main thread on every extension ping.
- The Electron main process is typechecked via `checkJs`, which found two real
  bugs.
- Scrapers drop their broad `[class*="..."]` fallback tiers, which matched page
  chrome and fed it to the model as the user's conversation.
- Conversation transcripts are still stored unencrypted; this is now documented
  in [docs/privacy.md](docs/privacy.md) and stated in the UI.

### Removed

- The stale nested `apps/extension/package-lock.json`, the unused root
  `lightningcss`, the unused `activeTab` permission, dead IPC channels, and
  `scripts/dev-server-with-ask.ts` — which had no `/ask` endpoint despite the
  name.

## [0.1.0]

Initial development releases. See the git history.
