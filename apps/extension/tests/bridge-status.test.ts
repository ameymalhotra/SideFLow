import { describe, expect, it } from 'vitest';
import {
  BRIDGE_STATUS_COPY,
  type BridgeStatusCode,
  codeForPortError,
  isStaleWorkerResponse,
} from '../src/lib/bridge-status';

/**
 * Every bridge failure used to look identical to the user: a grey icon and
 * "Desktop bridge unavailable". These codes exist so that "the app isn't
 * running", "the token is stale" and "the native host was never registered" —
 * which need completely different fixes — stop being indistinguishable.
 */
describe('codeForPortError', () => {
  it("maps Chrome's host-not-found wording to a registration problem", () => {
    expect(codeForPortError('Specified native messaging host not found.')).toBe(
      'host_not_registered',
    );
  });

  it('matches even when Chrome wraps the message', () => {
    expect(
      codeForPortError('Error: Specified native messaging host not found. (extra context)'),
    ).toBe('host_not_registered');
  });

  it('treats any other error as a crash rather than a config problem', () => {
    expect(codeForPortError('Native host has exited.')).toBe('host_crashed');
    expect(codeForPortError('Error when communicating with the native messaging host.')).toBe(
      'host_crashed',
    );
  });

  it('falls back to unreachable when there is no message at all', () => {
    expect(codeForPortError(undefined)).toBe('ws_unreachable');
    expect(codeForPortError('')).toBe('ws_unreachable');
  });
});

describe('BRIDGE_STATUS_COPY', () => {
  const codes: BridgeStatusCode[] = [
    'desktop_connected',
    'connecting',
    'ws_unreachable',
    'no_token',
    'auth_rejected',
    'host_not_registered',
    'host_crashed',
    'stale_worker',
  ];

  it('has copy for every status code', () => {
    for (const code of codes) {
      expect(BRIDGE_STATUS_COPY[code], `missing copy for ${code}`).toBeDefined();
    }
    expect(Object.keys(BRIDGE_STATUS_COPY).sort()).toEqual([...codes].sort());
  });

  it('gives every failure state a distinct title, so they are actually distinguishable', () => {
    const failures = codes.filter((c) => c !== 'desktop_connected' && c !== 'connecting');
    const titles = failures.map((c) => BRIDGE_STATUS_COPY[c].title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('offers an action for every state the user can do something about', () => {
    for (const code of ['ws_unreachable', 'no_token', 'auth_rejected', 'host_not_registered']) {
      expect(BRIDGE_STATUS_COPY[code as BridgeStatusCode].action).not.toBeNull();
    }
  });

  it('offers no action when things are working', () => {
    expect(BRIDGE_STATUS_COPY.desktop_connected.action).toBeNull();
    expect(BRIDGE_STATUS_COPY.connecting.action).toBeNull();
  });

  it('never blames the user or uses raw error text as the message', () => {
    for (const code of codes) {
      const { title, body } = BRIDGE_STATUS_COPY[code];
      expect(title.length).toBeGreaterThan(0);
      expect(body.length).toBeGreaterThan(0);
      expect(body).not.toMatch(/undefined|null|Error:/);
    }
  });
});

/**
 * Chrome keeps the registered manifest and service worker from when an unpacked
 * extension was loaded, but reads popup and options files from disk every time
 * they open. After a rebuild you get the new UI talking to the old worker: the
 * version looks wrong and every field reads "unknown" with no explanation.
 */
describe('isStaleWorkerResponse', () => {
  it('flags a response from a worker predating the status taxonomy', () => {
    // Exactly what the pre-0.2.0 background returned.
    expect(isStaleWorkerResponse({ connected: true, nativeMessaging: true })).toBe(true);
  });

  it('accepts a current response', () => {
    expect(
      isStaleWorkerResponse({
        code: 'desktop_connected',
        connected: true,
        nativeMessaging: true,
        lastRelayAt: null,
        detail: null,
      }),
    ).toBe(false);
  });

  it('does not flag a missing response, which means something else went wrong', () => {
    expect(isStaleWorkerResponse(undefined)).toBe(false);
  });

  it('flags a non-string code rather than trusting it', () => {
    expect(isStaleWorkerResponse({ code: 42 } as never)).toBe(true);
  });
});
