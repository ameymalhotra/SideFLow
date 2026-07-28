const { WebSocketServer } = require('ws');
const {
  WS_HOST,
  WS_PORT,
  MAX_WS_MESSAGE_BYTES,
  MAX_CONVERSATION_MESSAGES,
  ALLOWED_WS_SITES,
  AUTH_TIMEOUT_MS,
  AUTH_REJECTED_CLOSE_CODE,
} = require('./constants');

/**
 * Byte length of an incoming ws frame.
 *
 * `ws` hands the message handler a `RawData`, which is a Buffer, an ArrayBuffer,
 * or an array of Buffers when the frame arrived fragmented. Reading `.length`
 * directly is wrong for the latter two: on an ArrayBuffer it is `undefined`, so
 * any size comparison silently passes, and on a Buffer[] it is the number of
 * fragments rather than a byte count.
 *
 * @param {import('ws').RawData} raw
 * @returns {number}
 */
function rawDataByteLength(raw) {
  if (Array.isArray(raw)) return raw.reduce((total, part) => total + part.byteLength, 0);
  return /** @type {Buffer | ArrayBuffer} */ (raw).byteLength;
}

/**
 * Allow browser extensions, or no origin / localhost (the Node ws client used by
 * the native host sends no Origin header).
 *
 * Matching is done on the parsed hostname, not on a string prefix. A prefix test
 * against `http://localhost` also accepts `http://localhost.evil.com`, and one
 * against `http://127.0.0.1` also accepts `http://127.0.0.1.evil.com` — both are
 * ordinary registerable domains an attacker can point anywhere. The bridge token
 * is still required to do anything useful, but this check is the layer that is
 * supposed to stop a hostile page from reaching the socket at all.
 *
 * @param {string | undefined} origin
 * @returns {boolean}
 */
function isAllowedWsOrigin(origin) {
  if (!origin) return true;

  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    // Includes opaque origins such as the literal string "null".
    return false;
  }

  if (parsed.protocol === 'chrome-extension:' || parsed.protocol === 'moz-extension:') {
    return true;
  }

  if (parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  return host === WS_HOST || host === 'localhost' || host === '::1';
}

/**
 * @param {object} opts
 * @param {object} opts.desktopStore
 * @param {() => void} opts.scheduleBroadcast
 * @param {() => string} opts.getBridgeToken
 * @param {import('electron').App} opts.electronApp
 */
function startExtensionBridge({ desktopStore, scheduleBroadcast, getBridgeToken, electronApp }) {
  const bridgeToken = getBridgeToken();
  const wsServer = new WebSocketServer({
    host: WS_HOST,
    port: WS_PORT,
    maxPayload: MAX_WS_MESSAGE_BYTES,
  });

  wsServer.on('connection', (ws, req) => {
    const origin = req.headers['origin'] ?? '';
    if (!isAllowedWsOrigin(origin)) {
      ws.close(AUTH_REJECTED_CLOSE_CODE, 'Forbidden origin');
      return;
    }

    let authenticated = false;

    const authTimer = setTimeout(() => {
      if (!authenticated) {
        ws.close(4001, 'Auth timeout');
      }
    }, AUTH_TIMEOUT_MS);

    ws.on('message', (raw) => {
      if (rawDataByteLength(raw) > MAX_WS_MESSAGE_BYTES) {
        ws.close(4002, 'Payload too large');
        return;
      }

      try {
        const message = JSON.parse(raw.toString());

        if (!authenticated) {
          if (
            message.type === 'auth' &&
            typeof message.token === 'string' &&
            message.token === bridgeToken
          ) {
            authenticated = true;
            clearTimeout(authTimer);
            ws.send(JSON.stringify({ type: 'auth_ok' }));
            ws.send(JSON.stringify({ type: 'request_context' }));
            const extension = desktopStore.getState().extension;
            desktopStore.setExtensionStatus({
              connected: true,
              clients: extension.clients + 1,
              lastSeenAt: Date.now(),
              lastError: null,
            });
            scheduleBroadcast();
          } else {
            // Record it. This used to close the socket and say nothing, so a
            // stale token looked identical to "the extension was never
            // installed" from the desktop side.
            desktopStore.setExtensionStatus({
              lastError:
                'An extension tried to connect with an invalid pairing token. ' +
                'Reload the extension, or quit and relaunch SideFlow Desktop.',
            });
            scheduleBroadcast();
            ws.close(AUTH_REJECTED_CLOSE_CODE, 'Invalid token');
          }
          return;
        }

        if (message.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
          desktopStore.setExtensionStatus({
            connected: true,
            lastSeenAt: Date.now(),
            lastError: null,
          });
          scheduleBroadcast();
          return;
        }

        if (message.type === 'site_left') {
          if (typeof message.site === 'string' && ALLOWED_WS_SITES.has(message.site)) {
            desktopStore.removeConversationForSiteLeave({
              site: message.site,
              url: typeof message.url === 'string' ? message.url : null,
            });
            desktopStore.setExtensionStatus({
              connected: true,
              lastSeenAt: Date.now(),
              lastSite: message.site,
              lastError: null,
            });
            scheduleBroadcast();
          }
          return;
        }

        if (
          (message.type === 'chat_update' || message.type === 'site_detected') &&
          Array.isArray(message.messages)
        ) {
          if (typeof message.site !== 'string' || !ALLOWED_WS_SITES.has(message.site)) {
            ws.send(
              JSON.stringify({
                type: 'error',
                code: 'invalid_site',
                message: 'Unknown or missing site',
              }),
            );
            return;
          }
          if (message.messages.length > MAX_CONVERSATION_MESSAGES) {
            message.messages = message.messages.slice(-MAX_CONVERSATION_MESSAGES);
          }

          desktopStore.upsertConversation(message);
          desktopStore.setExtensionStatus({
            connected: true,
            lastSeenAt: Date.now(),
            lastSite: typeof message.site === 'string' ? message.site : null,
            lastConversationId:
              typeof message.conversationId === 'string'
                ? message.conversationId
                : typeof message.url === 'string'
                  ? `${message.site ?? 'browser'}:${message.url}`
                  : null,
            lastError: null,
          });
          scheduleBroadcast();
        }
      } catch (error) {
        if (!authenticated) {
          ws.close(AUTH_REJECTED_CLOSE_CODE, 'Bad auth payload');
          return;
        }
        desktopStore.setExtensionStatus({
          connected: true,
          lastSeenAt: Date.now(),
          lastError: error instanceof Error ? error.message : 'Failed to parse extension payload',
        });
        scheduleBroadcast();
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (!authenticated) return;
      const current = desktopStore.getState().extension;
      const clients = Math.max(0, current.clients - 1);
      desktopStore.setExtensionStatus({
        clients,
        connected: clients > 0,
        lastSeenAt: Date.now(),
      });
      scheduleBroadcast();
    });
  });

  wsServer.on('listening', () => {
    desktopStore.setExtensionStatus({
      connected: false,
      clients: 0,
      lastError: null,
    });
    scheduleBroadcast();
  });

  wsServer.on('error', (error) => {
    const msg = error instanceof Error ? error.message : 'Extension bridge failed';
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    const hint =
      code === 'EADDRINUSE'
        ? ` (port ${WS_PORT} in use — quit other SideFlow Desktop, or stop dev:server / anything else bound to this port)`
        : '';
    desktopStore.setExtensionStatus({
      connected: false,
      lastError: msg + hint,
    });
    scheduleBroadcast();
    if (!electronApp.isPackaged) {
      console.error('[SideFlow] Extension WebSocket failed:', msg + hint);
    }
  });

  return wsServer;
}

module.exports = { startExtensionBridge, isAllowedWsOrigin, rawDataByteLength };
