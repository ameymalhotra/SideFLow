/**
 * The one vocabulary for "why isn't SideFlow working".
 *
 * Before this, every failure looked identical to the user: a grey toolbar icon
 * and a popup that said "Desktop bridge unavailable". "The desktop app isn't
 * running", "the desktop app is running but the token is stale", and "the native
 * messaging host was never registered" need completely different fixes, and the
 * extension already knew which was which — it just threw the information away.
 *
 * Produced by the native host and the extension; consumed by the popup, the
 * toolbar tooltip, and the options page.
 */
export type BridgeStatusCode =
  | 'desktop_connected'
  | 'ws_unreachable'
  | 'no_token'
  | 'auth_rejected'
  | 'host_not_registered'
  | 'host_crashed'
  | 'connecting';

export interface BridgeStatus {
  code: BridgeStatusCode;
  /** Whether context is actually flowing to the desktop app. */
  connected: boolean;
  /** Whether the native messaging port is open (not the same thing). */
  nativeMessaging: boolean;
  /** Unix ms of the last successful relay, or null. */
  lastRelayAt: number | null;
  /** Raw error text, for diagnostics. Not shown as the primary message. */
  detail: string | null;
}

interface StatusCopy {
  title: string;
  body: string;
  /** Label for the one action that might fix it, if any. */
  action: 'retry' | 'open_desktop' | 'reload_extension' | null;
}

export const BRIDGE_STATUS_COPY: Record<BridgeStatusCode, StatusCopy> = {
  desktop_connected: {
    title: 'Connected',
    body: 'SideFlow Desktop is receiving this conversation.',
    action: null,
  },
  connecting: {
    title: 'Connecting…',
    body: 'Reaching SideFlow Desktop.',
    action: null,
  },
  ws_unreachable: {
    title: "SideFlow Desktop isn't running",
    body: 'Start the desktop app, then try again.',
    action: 'retry',
  },
  no_token: {
    title: 'Finish setup',
    body: 'Launch SideFlow Desktop once so it can create the pairing token.',
    action: 'open_desktop',
  },
  auth_rejected: {
    title: 'Pairing token is stale',
    body: 'Quit SideFlow Desktop and start it again to re-pair.',
    action: 'open_desktop',
  },
  host_not_registered: {
    title: 'Desktop app not detected',
    body: 'Launch SideFlow Desktop once, then reload this extension from chrome://extensions.',
    action: 'reload_extension',
  },
  host_crashed: {
    title: 'The bridge stopped unexpectedly',
    body: 'This is usually temporary. Retry, or restart SideFlow Desktop.',
    action: 'retry',
  },
};

/** Chrome's exact wording when no native-messaging manifest matches the host name. */
const HOST_NOT_FOUND = 'Specified native messaging host not found.';

/**
 * Map a `chrome.runtime.lastError` message from a native-messaging port to a
 * status code.
 *
 * The "host not found" case is worth distinguishing: Chrome reports it whenever
 * the manifest is missing, unreadable, or fails to parse, which in practice
 * almost always means the desktop app has never been launched — but the message
 * gives the user no way to know that.
 */
export function codeForPortError(message: string | undefined): BridgeStatusCode {
  if (!message) return 'ws_unreachable';
  if (message.includes(HOST_NOT_FOUND)) return 'host_not_registered';
  return 'host_crashed';
}
