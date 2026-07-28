import { describe, expect, it } from 'vitest';
import {
  AUTH_RECONNECT_DELAYS_MS,
  AUTH_REJECTED_CLOSE_CODE,
  MAX_NATIVE_TO_EXTENSION_BYTES,
  MAX_WS_MESSAGE_BYTES,
  RECONNECT_DELAYS_MS,
} from '../../electron/constants.js';

/**
 * Chrome's native-messaging limits are asymmetric: roughly 4 GB
 * extension-to-host, but 1 MB host-to-extension. The host used to check its
 * outbound frames against the 2 MB WebSocket payload cap, so a frame between
 * 1 MB and 2 MB was written happily and then killed the port with no diagnostic.
 */
describe('native messaging size limits', () => {
  const CHROME_HOST_TO_EXTENSION_LIMIT = 1024 * 1024;

  it('keeps host-to-extension frames under Chrome hard limit', () => {
    expect(MAX_NATIVE_TO_EXTENSION_BYTES).toBeLessThan(CHROME_HOST_TO_EXTENSION_LIMIT);
  });

  it('leaves headroom for framing overhead rather than sitting on the boundary', () => {
    const headroom = CHROME_HOST_TO_EXTENSION_LIMIT - MAX_NATIVE_TO_EXTENSION_BYTES;
    expect(headroom).toBeGreaterThanOrEqual(64 * 1024);
  });

  // The bug: one constant was used for both directions.
  it('is a separate, smaller limit than the WebSocket payload cap', () => {
    expect(MAX_NATIVE_TO_EXTENSION_BYTES).not.toBe(MAX_WS_MESSAGE_BYTES);
    expect(MAX_NATIVE_TO_EXTENSION_BYTES).toBeLessThan(MAX_WS_MESSAGE_BYTES);
  });

  it('still allows a WebSocket payload big enough for a long conversation', () => {
    expect(MAX_WS_MESSAGE_BYTES).toBeGreaterThanOrEqual(1024 * 1024);
  });
});

/**
 * The host used to reset its backoff counter on WebSocket `open`, before
 * checking whether it had a usable token. A socket that opened and was then
 * closed for want of a token therefore reset the ladder every time, producing a
 * permanent one-second retry loop with an error logged on each pass.
 */
describe('reconnect ladders', () => {
  it('starts the transport ladder fast, for genuinely transient failures', () => {
    expect(RECONNECT_DELAYS_MS[0]).toBeLessThanOrEqual(1000);
  });

  it('backs the auth ladder off much further, since a bad token will not self-heal', () => {
    expect(AUTH_RECONNECT_DELAYS_MS[0]).toBeGreaterThanOrEqual(5000);
    expect(AUTH_RECONNECT_DELAYS_MS[0]).toBeGreaterThan(RECONNECT_DELAYS_MS[0]);
  });

  it.each([
    ['transport', RECONNECT_DELAYS_MS],
    ['auth', AUTH_RECONNECT_DELAYS_MS],
  ])('%s delays increase monotonically', (_label, ladder) => {
    for (let i = 1; i < ladder.length; i++) {
      expect(ladder[i]).toBeGreaterThan(ladder[i - 1]);
    }
  });

  it('caps both ladders at a minute or less, so recovery is never unreasonably slow', () => {
    expect(Math.max(...RECONNECT_DELAYS_MS)).toBeLessThanOrEqual(60000);
    expect(Math.max(...AUTH_RECONNECT_DELAYS_MS)).toBeLessThanOrEqual(60000);
  });
});

describe('auth rejection close code', () => {
  it('is in the application-defined range so it cannot collide with a protocol code', () => {
    expect(AUTH_REJECTED_CLOSE_CODE).toBeGreaterThanOrEqual(4000);
    expect(AUTH_REJECTED_CLOSE_CODE).toBeLessThanOrEqual(4999);
  });
});
