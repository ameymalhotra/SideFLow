# Privacy

SideFlow runs entirely on your machine. There is no SideFlow server, no account,
and no telemetry. This document says exactly what is captured, where it is
written, and what leaves your computer — including the parts that are not
flattering.

## What is captured

When you have a conversation open on ChatGPT, Claude or Gemini, the extension
reads the **visible message text** of that conversation from the page and sends
it to the desktop app.

That is the full conversation, both your messages and the assistant's — it has to
be, since answering a follow-up requires the context.

Not captured: cookies, credentials, page assets, anything from other tabs, or
anything from any site other than the four supported hosts. The extension holds
`host_permissions` for those hosts only.

## Where it is stored

Everything lives in the desktop app's user-data directory:

| Platform | Path |
| --- | --- |
| macOS | `~/Library/Application Support/sideflow-desktop/` |
| Linux | `~/.config/sideflow-desktop/` |
| Windows | `%APPDATA%\sideflow-desktop\` |

Tray → **Open Data Folder** takes you there.

| File | Contents | Protection |
| --- | --- | --- |
| `desktop-state.json` | Captured conversations, your SideFlow follow-up threads, preferences, configured model list | **Unencrypted.** File permissions only (mode `0644`) |
| `desktop-secrets.bin` | API keys | Encrypted with the OS keychain via Electron `safeStorage`, mode `0600` |
| `bridge-token.json` | The local pairing token | Mode `0600` |
| `overlay-state.json` | Orb position | Unencrypted; contains no conversation data |

### Conversation transcripts are stored unencrypted

This is worth stating plainly, because it is the one thing people are most likely
to assume otherwise.

`desktop-state.json` is a plain JSON file containing the full text of every
captured conversation. It is protected by filesystem permissions and nothing
else. Any process running as your user account can read it, as can anyone with
access to an unencrypted backup of your home directory.

**If you rely on full-disk encryption, that is what is protecting these
transcripts.**

API keys are treated differently and genuinely are encrypted. SideFlow refuses to
store a key at all if the OS keychain is unavailable, rather than falling back to
plaintext.

To remove stored conversations, use **Settings → Your data → Clear all data**, or
delete individual conversations from the Conversations list.

## What leaves your machine

Exactly one thing: when you ask a follow-up question, SideFlow sends your
question plus the relevant conversation context to **the model provider you
configured**, using **your** API key.

- Choose a cloud provider (OpenAI, Anthropic, OpenRouter, Gemini) and that data
  goes to them, under their terms and retention policy.
- Choose **Ollama** or a local endpoint and nothing leaves your machine at all.

SideFlow adds no intermediary. There is no proxy, no analytics, no crash
reporting, and no update check.

## The local bridge

The extension talks to the desktop app over a WebSocket on `127.0.0.1:9847`,
bound to loopback and reachable only from your own machine.

It is protected by two layers:

1. **A pairing token** — 256 random bits, generated on first launch and stored
   with mode `0600`. A client that cannot present it is disconnected.
2. **An origin allowlist** — only the one pinned extension ID may connect.

The browser extension never opens this socket directly. It talks to a Native
Messaging host, which Chrome launches, and that host holds the WebSocket.

## What SideFlow does not do

- No account, sign-in, or cloud sync.
- No telemetry, analytics, or usage reporting of any kind.
- No automatic update check — the app makes no network request you did not ask
  for, other than to your configured model provider.
- No reading of pages other than the four supported chat hosts.
- No capture while you are on any other site.

## Removing everything

1. **Settings → Your data → Clear all data** removes conversations, settings and
   stored API keys, then restarts the app.
2. Remove the extension from `chrome://extensions`.
3. Delete the user-data directory listed above.
4. Delete the native messaging manifest, `com.sideflow.nmh.json`, from each
   browser's `NativeMessagingHosts` directory (on Windows, the
   `HKCU\Software\...\NativeMessagingHosts\com.sideflow.nmh` registry key).

Step 4 is manual because SideFlow does not install an uninstaller.

## Reporting a problem

Privacy or security issues should be reported privately — see
[SECURITY.md](../SECURITY.md).
