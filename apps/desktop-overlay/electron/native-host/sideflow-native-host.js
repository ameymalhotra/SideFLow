#!/usr/bin/env node
/**
 * Chrome Native Messaging host: stdin/stdout framing + WebSocket bridge to SideFlow Desktop.
 * Reads bridge token from the same userData path as Electron (see user-data-path.js).
 */
const WebSocket = require('ws');
const { readBridgeToken } = require('./user-data-path');

const {
  WS_URL,
  MAX_WS_MESSAGE_BYTES: MAX_WS_PAYLOAD,
  MAX_NATIVE_TO_EXTENSION_BYTES,
  AUTH_REJECTED_CLOSE_CODE,
  RECONNECT_DELAYS_MS,
  AUTH_RECONNECT_DELAYS_MS,
} = require('../constants');
const PING_INTERVAL_MS = 20000;

/**
 * Messages the host is willing to relay from the desktop app to the extension.
 *
 * An allowlist rather than a pass-through: everything the desktop currently
 * sends is a small control frame, but forwarding anything verbatim means a
 * future desktop feature could push a payload past Chrome's host-to-extension
 * limit and kill the port with no diagnosis.
 */
const RELAYABLE_TO_EXTENSION = new Set(['pong', 'request_context', 'error']);

let stdinBuffer = Buffer.alloc(0);
let ws = null;
let wsAuthenticated = false;
/** Messages from the extension before WS auth completes; flushed after auth_ok. */
const pendingFromChrome = [];
const MAX_PENDING = 50;
let reconnectAttempt = 0;
let reconnectTimer = null;
let pingTimer = null;
let extensionAlive = true;

/**
 * Write a message to the extension over stdout.
 *
 * Chrome's limit in this direction is 1 MB — not the 4 GB it allows
 * extension-to-host, and not the 2 MB WebSocket payload cap this used to be
 * checked against. A frame between those two sizes was written happily and then
 * killed the port.
 */
function sendToChrome(obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  if (payload.length > MAX_NATIVE_TO_EXTENSION_BYTES) {
    console.error(
      `SideFlow native host: dropping ${payload.length}-byte "${obj?.type}" frame; ` +
        `Chrome's host-to-extension limit is ${MAX_NATIVE_TO_EXTENSION_BYTES} bytes.`,
    );
    // Say something small rather than going silent.
    sendToChrome({ type: 'error', code: 'payload_too_large', originalType: obj?.type ?? null });
    return;
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(payload.length, 0);
  process.stdout.write(header);
  process.stdout.write(payload);
}

/** Log a repeating condition once per state change, not once per retry. */
let lastLoggedReason = null;
function logOnce(reason, message) {
  if (lastLoggedReason === reason) return;
  lastLoggedReason = reason;
  console.error(message);
}

function stopPing() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function startPing() {
  stopPing();
  pingTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN && wsAuthenticated) {
      ws.send(JSON.stringify({ type: 'ping' }));
    }
  }, PING_INTERVAL_MS);
}

/**
 * @param {'transport' | 'auth'} [kind] - `auth` uses a much slower ladder: a
 *   missing or rejected token is a configuration problem, not a transient blip,
 *   so retrying it on the network schedule just burns CPU and floods the log.
 */
function scheduleReconnect(kind = 'transport') {
  if (reconnectTimer || !extensionAlive) return;
  const ladder = kind === 'auth' ? AUTH_RECONNECT_DELAYS_MS : RECONNECT_DELAYS_MS;
  const delay = ladder[Math.min(reconnectAttempt, ladder.length - 1)];
  reconnectAttempt++;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket();
  }, delay);
}

function connectWebSocket() {
  if (!extensionAlive) return;
  stopPing();
  wsAuthenticated = false;

  try {
    ws = new WebSocket(WS_URL, { maxPayload: MAX_WS_PAYLOAD });
  } catch {
    scheduleReconnect();
    return;
  }

  ws.on('open', () => {
    // NOTE: the backoff is NOT reset here. A socket that opens and is then
    // closed for want of a valid token would otherwise reset the ladder on every
    // attempt, producing a permanent 1-second retry loop. It resets on auth_ok,
    // which is the only point at which the connection is actually usable.
    const token = readBridgeToken();
    if (!token) {
      logOnce(
        'no_token',
        'SideFlow native host: no bridge token. Start SideFlow Desktop once so it can create bridge-token.json in user data.',
      );
      sendToChrome({ type: 'bridge_error', code: 'no_token' });
      ws.close();
      // `close` schedules the retry; doing it here too would double-book it.
      return;
    }
    ws.send(JSON.stringify({ type: 'auth', token }));
  });

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (!wsAuthenticated) {
      if (msg.type === 'auth_ok') {
        wsAuthenticated = true;
        reconnectAttempt = 0;
        lastLoggedReason = null;
        startPing();
        while (pendingFromChrome.length > 0) {
          const queued = pendingFromChrome.shift();
          forwardFromChromeToWs(queued);
        }
        sendToChrome({ type: 'bridge_ready' });
      }
      return;
    }
    if (typeof msg.type === 'string' && RELAYABLE_TO_EXTENSION.has(msg.type)) {
      sendToChrome(msg);
    }
  });

  ws.on('close', (code) => {
    const wasAuthed = wsAuthenticated;
    wsAuthenticated = false;
    stopPing();
    ws = null;

    if (wasAuthed) {
      sendToChrome({ type: 'bridge_lost' });
      lastLoggedReason = null;
      scheduleReconnect('transport');
      return;
    }

    // Never authenticated. This is the case that used to leave the extension
    // grey forever with no explanation: no bridge_lost was sent, because there
    // had been no bridge to lose.
    if (code === AUTH_REJECTED_CLOSE_CODE) {
      logOnce(
        'auth_rejected',
        'SideFlow native host: the desktop app rejected the bridge token. Quit and relaunch SideFlow Desktop to re-pair.',
      );
      sendToChrome({ type: 'bridge_error', code: 'auth_rejected' });
      scheduleReconnect('auth');
      return;
    }
    scheduleReconnect(lastLoggedReason === 'no_token' ? 'auth' : 'transport');
  });

  ws.on('error', (err) => {
    // Previously an empty block, which is exactly where the "is the desktop app
    // even running?" signal was being thrown away.
    if (!wsAuthenticated) {
      logOnce(
        'ws_unreachable',
        `SideFlow native host: cannot reach SideFlow Desktop (${err?.message ?? err}).`,
      );
      sendToChrome({ type: 'bridge_error', code: 'ws_unreachable' });
    }
    // Retry is scheduled by on('close'), which always follows.
  });
}

function forwardFromChromeToWs(obj) {
  if (!wsAuthenticated) {
    pendingFromChrome.push(obj);
    if (pendingFromChrome.length > MAX_PENDING) {
      pendingFromChrome.splice(0, pendingFromChrome.length - MAX_PENDING);
    }
    return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    pendingFromChrome.push(obj);
    if (pendingFromChrome.length > MAX_PENDING) {
      pendingFromChrome.splice(0, pendingFromChrome.length - MAX_PENDING);
    }
    return;
  }
  try {
    ws.send(JSON.stringify(obj));
  } catch {
    /* ignore */
  }
}

function processStdinBuffer() {
  while (stdinBuffer.length >= 4) {
    const len = stdinBuffer.readUInt32LE(0);
    if (len > MAX_WS_PAYLOAD || len < 0) {
      process.exit(1);
    }
    if (stdinBuffer.length < 4 + len) break;
    const body = stdinBuffer.slice(4, 4 + len);
    stdinBuffer = stdinBuffer.slice(4 + len);
    let msg;
    try {
      msg = JSON.parse(body.toString('utf8'));
    } catch {
      continue;
    }
    forwardFromChromeToWs(msg);
  }
}

// stdin has no encoding set, so chunks always arrive as Buffers.
process.stdin.on('data', (/** @type {Buffer} */ chunk) => {
  stdinBuffer = Buffer.concat([stdinBuffer, chunk]);
  processStdinBuffer();
});

process.stdin.on('end', () => {
  extensionAlive = false;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  stopPing();
  if (ws) ws.close();
  process.exit(0);
});

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

connectWebSocket();
