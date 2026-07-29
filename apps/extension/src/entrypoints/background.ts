import type { BridgeStatus } from '../lib/bridge-status';
import { log } from '../lib/log';
import { NativeMessagingBridge } from '../lib/native-messaging-bridge';
import { initOptions, loadOptions } from '../lib/options';
import { CHAT_URL_PATTERNS, isSupportedChatUrl, SITES } from '../lib/sites';

export default defineBackground(() => {
  const bridge = new NativeMessagingBridge();
  const pendingMessages: object[] = [];
  const MAX_PENDING_MESSAGES = 50;
  const RECONNECT_ALARM = 'sideflow-native-reconnect';
  const RECONNECT_PERIOD_MINUTES = 1;
  /** True only after the desktop WebSocket has authenticated (not merely the native-messaging port). */
  let desktopBridgeReady = false;
  /** Unix ms of the last payload actually handed to the bridge. */
  let lastRelayAt: number | null = null;
  /** Long-lived ports from open popups, so status can be pushed rather than polled. */
  const statusSubscribers = new Set<chrome.runtime.Port>();

  const iconSizes = [16, 32, 48, 128];
  const connectedPaths = Object.fromEntries(
    iconSizes.map((s) => [s, `icon/icon-connected-${s}.png`]),
  );
  const disconnectedPaths = Object.fromEntries(iconSizes.map((s) => [s, `icon/icon-${s}.png`]));

  const setIconConnected = () => {
    chrome.action
      .setIcon({ path: connectedPaths })
      .catch((err) => log.error('setIcon failed (connected)', err));
    chrome.action.setTitle({ title: 'SideFlow - Connected' });
  };

  const setIconDisconnected = () => {
    chrome.action
      .setIcon({ path: disconnectedPaths })
      .catch((err) => log.error('setIcon failed (disconnected)', err));
    chrome.action.setTitle({ title: 'SideFlow - Disconnected' });
  };

  const ensureReconnectAlarm = () => {
    chrome.alarms.create(RECONNECT_ALARM, {
      periodInMinutes: RECONNECT_PERIOD_MINUTES,
    });
  };

  const clearReconnectAlarm = () => {
    chrome.alarms.clear(RECONNECT_ALARM).catch(() => {
      /* ignore */
    });
  };

  const ensureBridgeConnected = () => {
    bridge.connect();
  };

  const currentStatus = (): BridgeStatus => {
    const { code, detail } = bridge.status;
    return {
      code: desktopBridgeReady ? 'desktop_connected' : code,
      connected: desktopBridgeReady,
      nativeMessaging: bridge.connected,
      lastRelayAt,
      detail,
    };
  };

  const broadcastStatus = () => {
    const status = currentStatus();
    for (const port of statusSubscribers) {
      try {
        port.postMessage({ type: 'status', status });
      } catch {
        statusSubscribers.delete(port);
      }
    }
  };

  /**
   * Flush anything queued while the desktop app was unreachable.
   *
   * Deliberately driven by bridge_ready, not by the port opening. The queue used
   * to be spliced out on the transport 'connected' event, which fires before
   * anything is verified — so whenever the desktop app was absent, every queued
   * chat update was written into a doomed port and lost for good.
   */
  const flushPendingMessages = () => {
    if (pendingMessages.length === 0) return;
    const queued = pendingMessages.splice(0, pendingMessages.length);
    for (const payload of queued) bridge.send(payload);
    lastRelayAt = Date.now();
  };

  bridge.on('disconnected', () => {
    desktopBridgeReady = false;
    setIconDisconnected();
    ensureReconnectAlarm();
    broadcastStatus();
  });
  bridge.on('port_open', () => {
    // Transport only. The alarm stays armed until the desktop app actually
    // authenticates, so a port that opens and dies still gets retried.
    broadcastStatus();
  });

  // Disconnected until the native host reports bridge_ready (desktop WS authenticated).
  setIconDisconnected();
  ensureReconnectAlarm();

  const MAX_RELAY_BODY_BYTES = 2 * 1024 * 1024;
  // Sites the user has not disabled in options. Starts as everything so a
  // payload arriving before options load is not dropped.
  let enabledSites: ReadonlySet<string> = new Set(SITES);
  const ALLOWED_SITES: ReadonlySet<string> = new Set(SITES);

  void initOptions().then((options) => {
    enabledSites = new Set(options.enabledSites);
  });
  // Guarded: a missing "storage" permission must not throw out of the service
  // worker's top-level body, which would unregister every listener below.
  chrome.storage?.onChanged?.addListener(() => {
    void loadOptions().then((options) => {
      enabledSites = new Set(options.enabledSites);
    });
  });
  const MAX_MESSAGES_PER_UPDATE = 400;

  function isRelayablePayload(data: object): boolean {
    const msg = data as Record<string, unknown>;
    const t = msg.type;
    if (t === 'site_left') {
      return (
        typeof msg.site === 'string' &&
        ALLOWED_SITES.has(msg.site) &&
        (msg.url === undefined || typeof msg.url === 'string')
      );
    }
    if (t === 'site_detected' || t === 'chat_update') {
      if (typeof msg.site !== 'string' || !ALLOWED_SITES.has(msg.site)) return false;
      if (typeof msg.url !== 'string') return false;
      if (
        msg.scrapeQuality !== undefined &&
        msg.scrapeQuality !== 'primary' &&
        msg.scrapeQuality !== 'fallback' &&
        msg.scrapeQuality !== 'none'
      ) {
        return false;
      }
      const messages = msg.messages;
      if (!Array.isArray(messages) || messages.length > MAX_MESSAGES_PER_UPDATE) return false;
      for (const m of messages) {
        if (!m || typeof m !== 'object') return false;
        const row = m as Record<string, unknown>;
        if (typeof row.id !== 'string' || typeof row.content !== 'string') return false;
        if (row.role !== 'user' && row.role !== 'assistant') return false;
      }
      return true;
    }
    return false;
  }

  const sendToServer = (data: object) => {
    if (!isRelayablePayload(data)) {
      log.warn('dropped invalid relay payload');
      return;
    }
    let serializedSize = 0;
    try {
      serializedSize = JSON.stringify(data).length;
    } catch {
      log.warn('relay payload is not serializable');
      return;
    }
    if (serializedSize > MAX_RELAY_BODY_BYTES) {
      log.warn('relay payload exceeds max size');
      return;
    }
    // Gate on `ready`, not `connected`: an open port whose desktop app has not
    // authenticated will silently swallow anything sent to it.
    if (!bridge.ready) {
      pendingMessages.push(data);
      if (pendingMessages.length > MAX_PENDING_MESSAGES) {
        pendingMessages.splice(0, pendingMessages.length - MAX_PENDING_MESSAGES);
      }
      ensureBridgeConnected();
      return;
    }
    bridge.send(data);
    lastRelayAt = Date.now();
  };

  const queryPatterns = [...CHAT_URL_PATTERNS];

  const requestSupportedTabsContext = () => {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (activeList) => {
      const active = activeList[0];
      const tryTab = (tabId: number, onFail?: () => void) => {
        chrome.tabs.sendMessage(tabId, { type: 'get_context' }, (response) => {
          if (response && chrome.runtime.lastError == null) {
            sendToServer(response);
            return;
          }
          onFail?.();
        });
      };

      if (active?.id != null && isSupportedChatUrl(active.url)) {
        tryTab(active.id, () => {
          chrome.tabs.query({ url: queryPatterns }, (tabs) => {
            tabs.forEach((tab) => {
              if (tab.id) {
                chrome.tabs.sendMessage(tab.id, { type: 'get_context' }, (response) => {
                  if (response && chrome.runtime.lastError == null) {
                    sendToServer(response);
                  }
                });
              }
            });
          });
        });
        return;
      }

      chrome.tabs.query({ url: queryPatterns }, (tabs) => {
        tabs.forEach((tab) => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'get_context' }, (response) => {
              if (response && chrome.runtime.lastError == null) {
                sendToServer(response);
              }
            });
          }
        });
      });
    });
  };

  bridge.on('message', (data: unknown) => {
    const msg = data as { type?: string };
    if (msg.type === 'bridge_ready') {
      desktopBridgeReady = true;
      bridge.markReady();
      clearReconnectAlarm();
      setIconConnected();
      flushPendingMessages();
      requestSupportedTabsContext();
      broadcastStatus();
      return;
    }
    if (msg.type === 'bridge_lost') {
      desktopBridgeReady = false;
      bridge.markNotReady('ws_unreachable');
      setIconDisconnected();
      ensureReconnectAlarm();
      broadcastStatus();
      return;
    }
    // The host distinguishes "no token yet" from "token rejected" from "the
    // desktop app isn't listening". Each needs a different fix, so keep the code
    // rather than collapsing them into a grey icon.
    if (msg.type === 'bridge_error') {
      const code = (data as { code?: BridgeStatus['code'] }).code;
      desktopBridgeReady = false;
      bridge.markNotReady(code ?? 'ws_unreachable');
      setIconDisconnected();
      ensureReconnectAlarm();
      broadcastStatus();
      return;
    }
    if (msg.type === 'request_context') {
      requestSupportedTabsContext();
    }
  });

  // A long-lived port from the popup. Besides letting status be pushed instead
  // of polled, it keeps the MV3 service worker alive for as long as the popup is
  // open — exactly the window in which the user cares about the answer.
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'sideflow-popup') return;
    statusSubscribers.add(port);
    port.postMessage({ type: 'status', status: currentStatus() });
    port.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === 'reconnect_now') {
        // Without this the only recovery is waiting up to a minute for the alarm.
        ensureBridgeConnected();
        broadcastStatus();
      }
    });
    port.onDisconnect.addListener(() => statusSubscribers.delete(port));
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== RECONNECT_ALARM) return;
    if (bridge.ready) {
      clearReconnectAlarm();
      return;
    }
    ensureBridgeConnected();
  });

  chrome.runtime.onInstalled.addListener(() => {
    ensureReconnectAlarm();
    ensureBridgeConnected();
  });

  chrome.runtime.onStartup.addListener(() => {
    ensureReconnectAlarm();
    ensureBridgeConnected();
  });

  chrome.tabs.onActivated.addListener(() => {
    if (!desktopBridgeReady) {
      ensureBridgeConnected();
    }
  });

  chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    const nextUrl = changeInfo.url ?? tab.url;
    if (!isSupportedChatUrl(nextUrl)) return;
    if (!desktopBridgeReady) {
      ensureBridgeConnected();
      return;
    }
    if (changeInfo.status === 'complete') {
      requestSupportedTabsContext();
    }
  });

  chrome.runtime.onMessage.addListener(
    (
      message: {
        type: string;
        site?: string;
        url?: string;
        messages?: unknown[];
      },
      _sender,
      sendResponse,
    ) => {
      if (message.type === 'get_status') {
        // Kept as a cold-start fallback for a popup that opens before its
        // long-lived port is established.
        ensureBridgeConnected();
        sendResponse?.(currentStatus());
        return true;
      }
      const isAllowedSiteMessage =
        (message.type === 'site_detected' ||
          message.type === 'chat_update' ||
          message.type === 'site_left') &&
        typeof message.site === 'string' &&
        ALLOWED_SITES.has(message.site) &&
        enabledSites.has(message.site);
      if (isAllowedSiteMessage) {
        sendToServer(message);
      }
      sendResponse?.();
      return true;
    },
  );

  // Re-inject content script into currently open supported chat tabs.
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      if (tab?.id == null || !isSupportedChatUrl(tab.url)) return;
      chrome.scripting
        .executeScript({
          target: { tabId: tab.id },
          files: ['content-scripts/content.js'],
        })
        .catch(() => {
          // Tab may be invalid or not injectable; ignore
        });
    });
  });

  ensureBridgeConnected();
});
