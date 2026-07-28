import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHAT_HOSTS,
  CHAT_URL_PATTERNS,
  isSupportedChatUrl,
  siteForHost,
  urlMatchesSite,
} from '../src/lib/sites';

const extensionRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(extensionRoot, '..', '..');

describe('siteForHost', () => {
  it.each([
    ['chatgpt.com', 'chatgpt'],
    ['chat.openai.com', 'chatgpt'],
    ['gemini.google.com', 'gemini'],
    ['claude.ai', 'claude'],
  ])('maps %s to %s', (host, site) => {
    expect(siteForHost(host)).toBe(site);
  });

  it.each(['example.com', '', 'chatgpt.com.evil.net', 'notclaude.ai'])(
    'returns null for %s',
    (host) => {
      expect(siteForHost(host)).toBeNull();
    },
  );
});

describe('isSupportedChatUrl', () => {
  it.each([
    'https://chatgpt.com/c/abc',
    'https://chat.openai.com/c/abc',
    'https://gemini.google.com/app/xyz',
    'https://claude.ai/chat/uuid',
  ])('accepts %s', (url) => {
    expect(isSupportedChatUrl(url)).toBe(true);
  });

  it('accepts subdomains of a supported host', () => {
    expect(isSupportedChatUrl('https://www.chatgpt.com/c/abc')).toBe(true);
  });

  it.each([
    ['undefined', undefined],
    ['an empty string', ''],
    ['a malformed url', 'not a url'],
    ['an unrelated site', 'https://example.com'],
    // The suffix check must not be satisfiable by a lookalike domain.
    ['a lookalike suffix', 'https://evil-claude.ai.attacker.com'],
    ['a host merely ending in the name', 'https://notchatgpt.com/c/abc'],
  ])('rejects %s', (_label, url) => {
    expect(isSupportedChatUrl(url)).toBe(false);
  });
});

describe('urlMatchesSite', () => {
  it('matches a url to its own site', () => {
    expect(urlMatchesSite('https://claude.ai/chat/1', 'claude')).toBe(true);
  });

  it('does not match a url to a different site', () => {
    expect(urlMatchesSite('https://claude.ai/chat/1', 'chatgpt')).toBe(false);
  });

  it('returns false rather than throwing on a malformed url', () => {
    expect(urlMatchesSite('not a url', 'claude')).toBe(false);
  });
});

/**
 * The supported-site list is duplicated across four files that different build
 * steps read: this module (runtime), wxt.config.ts (manifest host_permissions),
 * content.ts (content-script matches), and the desktop's constants.js
 * (ALLOWED_WS_SITES, which the WebSocket bridge enforces).
 *
 * Until now that was maintained by a comment saying "keep in sync by hand".
 * Drift is silent and site-specific: the scraper works, the content script
 * never injects, or the desktop rejects the payload with an error the UI never
 * renders.
 */
describe('supported-site list stays in sync across its four homes', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  const hostsIn = (source: string) =>
    [...source.matchAll(/(?:\*:\/\/|https?:\/\/)([a-z0-9.-]+)\/\*/g)].map((m) => m[1]).sort();

  it('CHAT_URL_PATTERNS covers exactly CHAT_HOSTS', () => {
    expect(hostsIn(CHAT_URL_PATTERNS.join('\n'))).toEqual([...CHAT_HOSTS].sort());
  });

  it('wxt.config.ts host_permissions matches CHAT_URL_PATTERNS', () => {
    const config = read(join(extensionRoot, 'wxt.config.ts'));
    const block = config.match(/host_permissions:\s*\[([\s\S]*?)\]/)?.[1];
    expect(block, 'no host_permissions array found in wxt.config.ts').toBeTruthy();
    expect(hostsIn(block as string)).toEqual([...CHAT_HOSTS].sort());
  });

  it('content.ts matches cover the same hosts', () => {
    const content = read(join(extensionRoot, 'src/entrypoints/content.ts'));
    const block = content.match(/matches:\s*\[([\s\S]*?)\]/)?.[1];
    expect(block, 'no matches array found in content.ts').toBeTruthy();
    expect(hostsIn(block as string)).toEqual([...CHAT_HOSTS].sort());
  });

  it("the desktop bridge's ALLOWED_WS_SITES matches the scraper site ids", () => {
    const constants = read(join(repoRoot, 'apps/desktop-overlay/electron/constants.js'));
    const block = constants.match(/ALLOWED_WS_SITES\s*=\s*new Set\(\[([\s\S]*?)\]\)/)?.[1];
    expect(block, 'no ALLOWED_WS_SITES set found in constants.js').toBeTruthy();

    const allowed = [...(block as string).matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
    const scraperSites = [...new Set(CHAT_HOSTS.map(siteForHost))].sort();
    expect(allowed).toEqual(scraperSites);
  });
});
