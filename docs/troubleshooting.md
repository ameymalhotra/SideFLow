# Troubleshooting

Most problems are one of the six connection states below. Click the SideFlow
icon in your browser toolbar — the popup names the state, and each has its own
section here.

If you need to file an issue, use **Copy diagnostics** in that popup. It includes
the extension ID, bridge status and last error, and nothing from your
conversations.

---

## "SideFlow Desktop isn't running" {#ws-unreachable}

The extension found the bridge but nothing is listening on `127.0.0.1:9847`.

1. Start the desktop app (`npm run dev:desktop`).
2. Click **Retry now** in the popup.

If the desktop app *is* running, something else may hold the port — see
[port 9847 in use](#port-9847-in-use).

---

## "Finish setup" / no pairing token {#no-token}

The desktop app has never completed a first launch, so it has not created
`bridge-token.json`.

Start the desktop app once and leave it running for a few seconds. The extension
reconnects on its own.

---

## "Pairing token is stale" {#auth-rejected}

The desktop app rejected the token the native host offered — usually because the
app's user-data directory was cleared or restored while the host kept an old
copy.

Quit SideFlow Desktop completely (tray → **Quit**, not just closing the window)
and start it again.

---

## "Desktop app not detected" / "Specified native messaging host not found" {#manifest-not-written}

Chrome could not find the native messaging manifest. Its wording is unhelpful —
it means the manifest is missing, unreadable, or failed to parse, which almost
always means **the desktop app has never been launched on this machine**.

1. Start the desktop app once. It writes the manifest into every installed
   Chromium browser's `NativeMessagingHosts` directory (on Windows, into
   `HKCU`) on every launch.
2. Go to `chrome://extensions` and click the reload icon on SideFlow. Chrome
   caches the failure, so this step is usually necessary.

If it persists, open the desktop app's **Settings** — a failed registration is
reported there with the specific reason.

Manifest locations:

| Platform | Path |
| --- | --- |
| macOS | `~/Library/Application Support/<Browser>/NativeMessagingHosts/com.sideflow.nmh.json` |
| Linux | `~/.config/<browser>/NativeMessagingHosts/com.sideflow.nmh.json` |
| Windows | `HKCU\Software\<Vendor>\NativeMessagingHosts\com.sideflow.nmh` |

---

## "The bridge stopped unexpectedly" {#host-crashed}

The native host process exited. Click **Retry now**. If it recurs, the desktop
app's terminal output usually says why.

---

## Extension ID mismatch {#extension-id-mismatch}

Symptom: the manifest exists, the desktop app is running, and the extension still
cannot connect.

The desktop only accepts one extension ID. The extension pins that ID with a
`key` in `apps/extension/wxt.config.ts`, and
`apps/desktop-overlay/electron/native-host/allowed-origins.json` allowlists it.
If those diverge, nothing connects.

Check the ID in `chrome://extensions` against the one in `allowed-origins.json`.
They must match. `npm run check:manifest` asserts this on every build, so a
mismatch normally means the extension was built with the `key` removed.

The key in the repository is a **public** key. Nothing is missing and no private
key is required.

---

## The popup shows an old version, or everything reads "unknown" {#stale-worker}

Symptom: **Copy diagnostics** reports an old version number and
`status: unknown`, while `desktop: connected` looks fine.

Chrome reads popup and options files from disk every time they open, but it keeps
the **manifest and background service worker** from when the extension was loaded.
After rebuilding, you get the new UI talking to the old worker — which is why the
version looks stale and the status fields are empty.

Go to `chrome://extensions` and click the reload icon on SideFlow. The popup now
detects this state and says so directly.

Rebuilding the extension always needs that reload; only a full `npm run
dev:extension` session hot-reloads on its own.

---

## The installed app skipped setup and already has my chats {#shared-user-data}

Expected if you previously ran from source with a build before 0.2.0: both used
the same user-data directory, so the installed app inherited everything.

From 0.2.0 they are separate — `sideflow-desktop` for an installed build,
`sideflow-desktop-dev` for `npm run dev:desktop`. An installed app still keeps
its own data across upgrades, which is what you want; it just no longer picks up
whatever a dev run left behind.

A related consequence: **whichever build launched most recently owns the
extension bridge**, because it rewrites the native messaging launcher on every
start. If the extension is connected to the wrong one, launch the one you want
and reload the extension.

---

## Port 9847 is already in use {#port-9847-in-use}

The desktop app logs `EADDRINUSE` and the extension never connects.

Only one process may hold the port:

- Another SideFlow instance. In development the single-instance lock is skipped,
  so a second `npm run dev:desktop` will fight the first.
- The mock server (`npm run mock:desktop --workspace apps/extension`).

Find and stop it:

```bash
# macOS / Linux
lsof -nP -iTCP:9847 -sTCP:LISTEN

# Windows
netstat -ano | findstr :9847
```

---

## Port 5173 is already in use {#port-5173-in-use}

`npm run dev:desktop` fails immediately with:

```
error when starting dev server:
Error: Port 5173 is already in use
```

Another Vite dev server — very often from an unrelated project — holds the port.

```bash
# macOS / Linux
lsof -nP -iTCP:5173 -sTCP:LISTEN

# Windows
netstat -ano | findstr :5173
```

Stop that process and re-run.

The port is fixed on purpose (`strictPort: true` in `vite.config.ts`). Electron
loads `http://localhost:5173` directly, so letting Vite fall back to 5174 would
start the app against a URL nothing is serving and open a blank window — a much
harder failure to diagnose than this one.

To use a different port you currently have to change it in three places:
`vite.config.ts`, the `dev` script in `apps/desktop-overlay/package.json`, and
`loadRenderer` in `electron/main.js`.

---

## "OS keychain unavailable" — API keys will not save {#linux-keyring}

SideFlow encrypts API keys with your operating system's keychain and **will not**
fall back to storing them in plaintext. If the keychain is unavailable, the key
is not saved and Settings says so.

Common on Linux with no keyring daemon running. Install one:

```bash
# GNOME
sudo apt install gnome-keyring

# KDE
sudo apt install kwalletmanager
```

Then restart SideFlow. If your desktop environment provides no keyring, you can
force a backend:

```bash
sideflow --password-store=gnome-libsecret
```

Settings shows the detected backend, which is the fastest way to confirm what
Electron actually picked.

---

## The overlay shows "Context may be incomplete"

The scraper matched a fallback selector rather than the site's stable markers,
which means the site's markup has changed. Answers may be based on a partial
conversation.

This is expected to happen periodically — these sites change without notice.
Please [open a scraper issue](https://github.com/ameymalhotra/SideFlow/issues/new?template=scraper-broken.yml);
a captured fixture (see `apps/extension/tests/fixtures/CAPTURE.md`) makes it
quick to fix and turns the fix into a permanent regression test.

---

## The overlay never shows any conversation

Work through, in order:

1. Is the toolbar icon green? If not, use the section above matching the popup's
   message.
2. Are you on a supported site? Only `chatgpt.com`, `chat.openai.com`,
   `claude.ai` and `gemini.google.com` are scraped. Other pages are rejected by
   design.
3. Reload the chat tab. The content script is injected on load; a tab open from
   before the extension was installed has none.
4. Check the desktop app's **Conversations** list. If the conversation is there,
   the capture worked and the problem is in the overlay's context picker.

---

## The global shortcut does nothing

Another application has already registered it. The desktop app detects this and
Settings shows a warning naming the shortcut. Pick a different one there.

The default is <kbd>Ctrl/Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd>. It is
deliberately not <kbd>Ctrl</kbd>+<kbd>Q</kbd>, which is the conventional Quit
accelerator on Windows and Linux.

---

## I closed the window and cannot get SideFlow back

It is in the system tray (menu bar on macOS). Click the tray icon for
**Settings** or **Quit**. On Windows the icon may be hidden behind the overflow
chevron near the clock.

---

## Paste does not work in the API key field

Fixed in 0.2.0. If you are on an older build, run from source.

---

## Nothing here matches

Open an issue with the **Copy diagnostics** output, your OS and browser version,
and the desktop app's terminal output. **Redact your API keys** before pasting.
