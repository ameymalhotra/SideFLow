# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately via GitHub Security Advisories:
[**Report a vulnerability**](https://github.com/ameymalhotra/SideFlow/security/advisories/new).

Expect an acknowledgement within a few days. This is a small project maintained
in spare time, so please be patient on fix timelines — but do tell us if you
believe a problem is being actively exploited.

## Scope

SideFlow runs entirely on the user's machine. There is no SideFlow server, no
account system, and no telemetry. The interesting attack surface is local.

**In scope:**

- **The local WebSocket bridge** (`127.0.0.1:9847`, `electron/extension-bridge.js`).
  It is authenticated with a random 256-bit token from `bridge-token.json` and
  restricted by an origin allowlist. Auth bypass, origin-check bypass, or a way
  for another local process to read the token are all in scope.
- **Native Messaging host registration** (`electron/register-native-messaging.js`).
  It writes manifests into other applications' config directories and, on
  Windows, `HKCU` registry keys. Path traversal, privilege issues, or a way to
  get an attacker-controlled binary launched are in scope.
- **The native host itself** (`electron/native-host/sideflow-native-host.js`),
  including its stdio framing — it parses length-prefixed frames from a browser.
- **API key storage.** Keys are encrypted with Electron `safeStorage` into
  `desktop-secrets.bin`. Anything that causes a key to be written in plaintext,
  logged, or transmitted anywhere other than the configured provider is in scope.
- **The content scripts and scrapers.** They run on ChatGPT, Claude, and Gemini
  pages. Anything that lets page content escape the content-script boundary or
  reach the Electron main process as executable input is in scope.
- **Electron hardening regressions** — `contextIsolation`, `nodeIntegration`,
  the CSP in `index.html`, or `webPreferences` changes that weaken them.
- **The SSRF guard in `validateBaseUrl`** (`electron/llm-inference.js`), which
  rejects non-loopback private hosts. Bypasses are in scope.

**Out of scope:**

- **Conversation transcripts are stored unencrypted** in `desktop-state.json`
  inside the app's user-data directory, protected only by filesystem
  permissions. This is a known, documented design choice — see
  [docs/privacy.md](docs/privacy.md). Reports that "transcripts are readable by
  the local user" are not vulnerabilities. A way for a *different* user or a
  sandboxed process to read them is.
- Anything requiring the attacker to already have code execution as the same OS
  user.
- Vulnerabilities in ChatGPT/Claude/Gemini themselves, or in upstream
  dependencies without a demonstrated impact on SideFlow.
- Unsigned builds triggering Gatekeeper/SmartScreen warnings. SideFlow is
  distributed as source; this is expected.
- Missing hardening on the desktop build (no notarization, no auto-update).
  Known and documented.

## Supported versions

Only the latest release on `main` receives fixes.
