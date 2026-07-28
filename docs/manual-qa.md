# Manual QA checklist

CI covers lint, types, unit tests and both builds. It cannot cover the tray, the
global shortcut, clipboard behaviour, native-host registration, or the actual
browser↔desktop round trip — all of which are platform-specific and have broken
before.

Walk this before tagging a release. If you are reviewing a PR that touches any of
these areas, walk the relevant section on at least your own OS and say which one
in the PR.

Legend: **[all]** every platform · **[mac]** / **[win]** / **[linux]** as marked.

---

## 1. First run from a clean state

Simulate a new user by moving the user-data directory aside (see
[docs/privacy.md](privacy.md) for the path) rather than deleting it.

- [ ] **[all]** `npm ci` from the repo root succeeds on a fresh clone.
- [ ] **[all]** `npm run dev:desktop` starts and the onboarding wizard appears.
- [ ] **[all]** **Paste works in the API key field** (⌘V / Ctrl+V). This was
      broken outright before 0.2.0 — there was no application menu, and Electron
      binds the clipboard accelerators through menu roles.
- [ ] **[all]** Saving a key shows it as Configured.
- [ ] **[linux]** With no keyring daemon running, saving a key shows "OS keychain
      unavailable" with an explanation — not a silent failure that leaves the row
      reading "Missing".

## 2. Extension pairing

- [ ] **[all]** `npm run build:extension`, then load `dist/chrome-mv3` unpacked.
- [ ] **[all]** The toolbar icon turns green within 60 seconds.
- [ ] **[all]** The popup says "Connected".
- [ ] **[all]** **Open the popup while the desktop app is stopped, then start the
      app.** The popup updates itself without being closed and reopened.
- [ ] **[all]** "Retry now" reconnects immediately rather than waiting for the
      one-minute alarm.
- [ ] **[all]** "Copy diagnostics" copies a block containing the extension ID and
      status, and nothing from any conversation.

## 3. Capture and answer

- [ ] **[all]** Open a conversation on ChatGPT, Claude, and Gemini in turn. Each
      appears in the desktop app's Conversations list.
- [ ] **[all]** Ask a follow-up in the overlay; the answer references the scraped
      conversation.
- [ ] **[all]** No "Context may be incomplete" warning on a normal conversation.
      If one appears, a scraper needs updating.
- [ ] **[all]** Switch context in the picker and immediately send a question. The
      answer is about the newly-selected conversation, not the previous one.
- [ ] **[all]** Cancel a streaming response mid-flight; the UI settles cleanly.

## 4. Window lifecycle — the one that used to strand the app

- [ ] **[win] [linux]** **Close the manager window.** The app keeps running.
- [ ] **[win] [linux]** Tray → **Settings…** reopens it. *(Before 0.2.0 settings
      became permanently unreachable here, and the app could not be quit at all.)*
- [ ] **[all]** Tray → **Quit** exits cleanly; no process is left behind.
- [ ] **[win]** On first close, a notification explains the app is in the tray.
- [ ] **[mac]** Clicking the dock icon reopens the manager window.
- [ ] **[all]** With the manager window closed, clicking "Open SideFlow Desktop"
      in the extension popup (`sideflow://manager`) reopens it.
- [ ] **[all]** Tray → **Open Data Folder** opens the right directory.

## 5. Overlay

- [ ] **[all]** Toggle the shortcut ~10 times rapidly. The window is never
      orb-sized while the panel is supposed to be open, and the toggle never
      reverses direction.
- [ ] **[all]** Drag the orb to each screen corner; it stays on screen and its
      position survives a restart.
- [ ] **[all]** With a second monitor: drag the orb there, unplug the monitor, and
      confirm the orb reappears on the remaining screen.
- [ ] **[all]** Set "Keyboard shortcut only"; the orb hides and the shortcut still
      opens the panel.
- [ ] **[all]** The gear button in the panel header opens Settings.
- [ ] **[mac]** The overlay floats above full-screen apps.

## 6. Shortcut

- [ ] **[all]** The default is Ctrl/Cmd+Shift+Space — **not** Ctrl+Q, which is
      the conventional Quit accelerator on Windows and Linux.
- [ ] **[all]** Change it in Settings; the new one works and the old one stops.
- [ ] **[all]** Set one another app already owns. Settings warns that
      registration failed rather than silently doing nothing.
- [ ] **[all]** Every place the UI names the shortcut shows the one actually
      registered.

## 7. Providers

- [ ] **[all]** Configure Ollama on a non-default port using base URL alone, with
      no API key. It saves and works.
- [ ] **[all]** Save an API key for a provider that already has a base URL, then
      confirm **the base URL survives**. *(It used to be silently erased.)*
- [ ] **[all]** The Custom provider is usable with a base URL alone.
- [ ] **[all]** A LAN address such as `http://192.168.1.5:11434/v1` is rejected
      with an explanation. This is the SSRF guard and is deliberate.
- [ ] **[all]** Remove a key; the provider returns to "Missing".

## 8. Reconnection

- [ ] **[all]** Quit the desktop app with the extension connected. The popup says
      "SideFlow Desktop isn't running" — not a stale "Connected".
- [ ] **[all]** Relaunch. The extension reconnects without a manual reload.
- [ ] **[all]** **Send messages in a chat tab while the desktop app is stopped**,
      then start it. Those updates arrive rather than being dropped. *(They used
      to be lost permanently.)*
- [ ] **[all]** With the desktop app stopped, leave the browser for a few minutes
      and confirm the host is not spinning — the desktop terminal and the
      browser's native-host log should not fill with repeated errors.

## 9. Data control

- [ ] **[all]** Export settings only; the file contains no conversations and no
      API keys.
- [ ] **[all]** Export everything; conversations are present, API keys still are
      not.
- [ ] **[all]** Clear all data asks for confirmation, then restarts into a clean
      first run.
- [ ] **[all]** Delete a single conversation; it disappears from both the manager
      and the overlay picker.

## 10. Packaging

- [ ] **[all]** `npm run dist --workspace apps/desktop-overlay` succeeds.
- [ ] **[all]** `node scripts/check-asar-size.mjs` passes.
- [ ] **[all]** The packaged app launches and reaches the same state as the dev
      build — in particular, native messaging registers from the packaged
      location, which is a different code path from dev.
- [ ] **[mac]** Gatekeeper will block the unsigned build. This is expected;
      right-click → Open to bypass for testing.

---

## Recording the result

Note in the release PR which platforms were walked. "macOS only" is a fine and
useful answer — it tells the next person what has not been checked.
