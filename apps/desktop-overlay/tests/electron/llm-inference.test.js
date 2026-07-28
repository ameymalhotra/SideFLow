import { describe, expect, it } from 'vitest';
import { validateBaseUrl } from '../../electron/llm-inference.js';

/**
 * validateBaseUrl is an SSRF guard, not a formatting helper. It sits between a
 * user-supplied string in the settings UI and a fetch the main process makes,
 * so the rejection cases matter more than the acceptance ones.
 */
describe('validateBaseUrl', () => {
  describe('empty input', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['empty string', ''],
      ['whitespace only', '   '],
      ['a number', 42],
    ])('returns null for %s rather than throwing', (_label, input) => {
      expect(validateBaseUrl(input)).toBeNull();
    });
  });

  describe('accepts', () => {
    it('an https public host', () => {
      expect(validateBaseUrl('https://api.openai.com/v1')).toBe('https://api.openai.com/v1');
    });

    it('http on localhost, which is how Ollama is reached', () => {
      expect(validateBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/v1');
    });

    it('http on 127.0.0.1', () => {
      expect(validateBaseUrl('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1:11434/v1');
    });

    it('any address in 127/8, not just 127.0.0.1', () => {
      expect(validateBaseUrl('http://127.1.2.3:11434/v1')).toBe('http://127.1.2.3:11434/v1');
    });

    it('trims surrounding whitespace', () => {
      expect(validateBaseUrl('  https://api.openai.com/v1  ')).toBe('https://api.openai.com/v1');
    });
  });

  describe('rejects', () => {
    it('a string that is not a URL', () => {
      expect(() => validateBaseUrl('not a url')).toThrow(/Invalid base URL/);
    });

    it.each([
      ['file', 'file:///etc/passwd'],
      ['ftp', 'ftp://example.com'],
      ['javascript', 'javascript:alert(1)'],
    ])('the %s scheme', (_label, input) => {
      expect(() => validateBaseUrl(input)).toThrow(/must use http/);
    });

    // The interesting half: a private address reachable from the user's machine
    // but not from the internet. Allowing these would turn a settings field into
    // a request forgery primitive against the LAN.
    it.each([
      ['RFC1918 192.168/16', 'http://192.168.1.5:11434/v1'],
      ['RFC1918 10/8', 'http://10.0.0.5:11434/v1'],
      ['RFC1918 172.16/12', 'http://172.16.0.1:11434/v1'],
      ['link-local 169.254/16 (cloud metadata)', 'http://169.254.169.254/latest/meta-data'],
      ['0.0.0.0/8', 'http://0.0.0.0:8080/v1'],
      ['IPv6 unique-local fd00::/8', 'http://[fd00::1]:11434/v1'],
      ['IPv6 link-local fe80::/10', 'http://[fe80::1]:11434/v1'],
    ])('a non-loopback private address: %s', (_label, input) => {
      expect(() => validateBaseUrl(input)).toThrow(/private or loopback/);
    });

    it('https to a private address, since the guard is about the host not the scheme', () => {
      expect(() => validateBaseUrl('https://192.168.1.5/v1')).toThrow(/private or loopback/);
    });

    it('https to loopback, which would otherwise bypass the http-only rule', () => {
      expect(() => validateBaseUrl('https://127.0.0.1/v1')).toThrow(/private or loopback/);
    });
  });
});
