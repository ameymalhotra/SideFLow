/** Chrome Native Messaging bridge to SideFlow desktop (host proxies to localhost WebSocket). */
import { type BridgeStatusCode, codeForPortError } from './bridge-status';
import { log } from './log';

const NATIVE_HOST = 'com.sideflow.nmh';
const RECONNECT_DELAYS = [1000, 2000, 5000, 10000, 30000];

/**
 * How long to wait for the host's first message before concluding the port is
 * dead. `connectNative` hands back a live-looking Port even when no host exists;
 * a manifest problem surfaces almost immediately via onDisconnect, but a host
 * that spawned and then failed to reach the desktop WebSocket just goes quiet.
 */
const HANDSHAKE_TIMEOUT_MS = 3000;

type Listener = (...args: unknown[]) => void;

export class NativeMessagingBridge {
  private port: chrome.runtime.Port | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Map<string, Listener[]>();
  private isReady = false;
  private lastError: string | null = null;
  private statusCode: BridgeStatusCode = 'connecting';

  on(event: string, fn: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
  }

  private emit(event: string, ...args: unknown[]): void {
    for (const fn of this.listeners.get(event) ?? []) fn(...args);
  }

  connect(): void {
    if (this.port) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      this.port = chrome.runtime.connectNative(NATIVE_HOST);
    } catch (err) {
      this.fail(codeForPortError(err instanceof Error ? err.message : undefined));
      return;
    }

    if (chrome.runtime.lastError?.message) {
      const message = chrome.runtime.lastError.message;
      this.port = null;
      this.lastError = message;
      this.fail(codeForPortError(message));
      return;
    }

    if (!this.port) {
      this.fail('host_crashed');
      return;
    }

    this.statusCode = 'connecting';
    // Transport only. Note this is NOT the signal that the desktop app is
    // reachable — `connectNative` returns a Port before anything is verified,
    // and treating it as "connected" is how queued messages used to be flushed
    // into a port that was about to die.
    this.emit('port_open');

    this.startHandshakeTimer();

    this.port.onMessage.addListener((msg: unknown) => {
      this.clearHandshakeTimer();
      this.emit('message', msg);
    });

    this.port.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError?.message;
      if (err) {
        this.lastError = err;
        log.warn('native messaging disconnected:', err);
      }
      this.clearHandshakeTimer();
      this.port = null;
      this.isReady = false;
      this.statusCode = codeForPortError(err);
      this.emit('disconnected');
      this.scheduleReconnect();
    });
  }

  /**
   * Called once the host reports the desktop WebSocket has authenticated. This
   * — not port creation — is when the connection is genuinely usable, so it is
   * also the only point at which the backoff should reset.
   */
  markReady(): void {
    this.clearHandshakeTimer();
    this.isReady = true;
    this.reconnectAttempt = 0;
    this.lastError = null;
    this.statusCode = 'desktop_connected';
  }

  markNotReady(code: BridgeStatusCode = 'ws_unreachable', detail?: string): void {
    this.isReady = false;
    this.statusCode = code;
    if (detail) this.lastError = detail;
  }

  send(data: object): void {
    if (!this.port) return;
    try {
      this.port.postMessage(data);
    } catch (e) {
      log.warn('native postMessage failed:', e);
    }
  }

  disconnect(): void {
    this.clearHandshakeTimer();
    try {
      this.port?.disconnect();
    } catch {
      // Already gone.
    }
    this.port = null;
    this.isReady = false;
  }

  /** The native-messaging port is open. Says nothing about the desktop app. */
  get connected(): boolean {
    return this.port != null;
  }

  /** The desktop app has authenticated and is actually receiving data. */
  get ready(): boolean {
    return this.isReady;
  }

  get status(): { code: BridgeStatusCode; detail: string | null } {
    return { code: this.statusCode, detail: this.lastError };
  }

  private fail(code: BridgeStatusCode): void {
    this.isReady = false;
    this.statusCode = code;
    this.scheduleReconnect();
  }

  private startHandshakeTimer(): void {
    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      if (this.isReady) return;
      // The host spawned but never said anything, which means it could not
      // reach the desktop WebSocket. Drop the port so the backoff applies
      // instead of sitting on a silent connection forever.
      log.warn('native host did not complete a handshake; reconnecting');
      this.statusCode = 'ws_unreachable';
      this.disconnect();
      this.emit('disconnected');
      this.scheduleReconnect();
    }, HANDSHAKE_TIMEOUT_MS);
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = RECONNECT_DELAYS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS.length - 1)];
    this.reconnectAttempt++;
    // MV3 can suspend the service worker before this fires; the chrome.alarms
    // fallback in background.ts is the reliable path. This just makes a fast
    // recovery possible while the worker happens to be alive.
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}
