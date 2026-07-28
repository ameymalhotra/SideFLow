import { describe, expect, it } from 'vitest';
import { isAllowedWsOrigin, rawDataByteLength } from '../../electron/extension-bridge.js';

/**
 * The origin allowlist is one of the two things standing between a random local
 * process (or a web page) and the conversation store. The other is the bridge
 * token.
 */
describe('isAllowedWsOrigin', () => {
  it('allows a Chrome extension origin', () => {
    expect(isAllowedWsOrigin('chrome-extension://mjciggeibjlglhiamfclofgcmgmjpbee')).toBe(true);
  });

  it('allows a Firefox extension origin', () => {
    expect(isAllowedWsOrigin('moz-extension://8b1e5f3a-0000-4000-8000-000000000000')).toBe(true);
  });

  it('allows a missing origin, which is what the Node native host sends', () => {
    expect(isAllowedWsOrigin(undefined)).toBe(true);
    expect(isAllowedWsOrigin('')).toBe(true);
  });

  it('allows loopback http origins', () => {
    expect(isAllowedWsOrigin('http://127.0.0.1:5173')).toBe(true);
    expect(isAllowedWsOrigin('http://localhost:5173')).toBe(true);
  });

  it.each([
    ['a public website', 'https://evil.example.com'],
    ['an https loopback origin', 'https://localhost:5173'],
    ['a file origin', 'file://'],
    ['a data origin', 'data:text/html,<script>'],
    ['the opaque "null" origin', 'null'],
    ['a malformed origin', 'not a url'],
  ])('rejects %s', (_label, origin) => {
    expect(isAllowedWsOrigin(origin)).toBe(false);
  });

  // Regression: the check used to be a string prefix test, so any registerable
  // domain beginning with "localhost" or "127.0.0.1" was accepted.
  it.each([
    ['http://localhost.evil.com'],
    ['http://localhost.evil.com:8080'],
    ['http://127.0.0.1.evil.com'],
    ['http://127.0.0.1evil.com'],
    ['http://localhostevil.com'],
  ])('rejects %s, which a prefix match would have allowed', (origin) => {
    expect(isAllowedWsOrigin(origin)).toBe(false);
  });
});

/**
 * Regression test. `ws` hands the message handler a RawData, which is a Buffer,
 * an ArrayBuffer, or an array of Buffers when the frame arrived fragmented.
 * Reading `.length` off it directly was wrong for the latter two: undefined on
 * an ArrayBuffer, so the size check silently passed, and the fragment *count*
 * on an array.
 */
describe('rawDataByteLength', () => {
  it('measures a Buffer', () => {
    expect(rawDataByteLength(Buffer.from('hello'))).toBe(5);
  });

  it('measures an ArrayBuffer, where .length would have been undefined', () => {
    const buf = new ArrayBuffer(64);
    expect(rawDataByteLength(buf)).toBe(64);
    // The bug this replaced:
    expect(/** @type {any} */ (buf).length).toBeUndefined();
  });

  it('sums a fragmented Buffer[], where .length would have been the fragment count', () => {
    const fragments = [Buffer.alloc(1000), Buffer.alloc(2000), Buffer.alloc(500)];
    expect(rawDataByteLength(fragments)).toBe(3500);
    // The bug this replaced: 3 fragments read as "3 bytes".
    expect(fragments.length).toBe(3);
  });

  it('reports zero for an empty frame', () => {
    expect(rawDataByteLength(Buffer.alloc(0))).toBe(0);
    expect(rawDataByteLength([])).toBe(0);
  });

  it('measures a multi-byte UTF-8 payload in bytes, not characters', () => {
    // 4 characters, 12 bytes. A character-based check would under-count by 3x.
    const raw = Buffer.from('日本語だ', 'utf8');
    expect(rawDataByteLength(raw)).toBe(12);
  });
});
