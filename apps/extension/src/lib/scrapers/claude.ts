import { log } from '../log';
import { urlMatchesSite } from '../sites';
import {
  createDOMObserver,
  createScrapedContext,
  getTextContent,
  messageId,
  sortByDocumentPosition,
} from './base';
import { extractClaudeConversationId } from './conversation-id';
import type { ChatMessage, ChatScraper, ScrapedContext, ScrapeQuality } from './types';

/**
 * Shadow roots present in the document, collected once per scrape.
 *
 * Finding them requires walking every element, which is expensive on a long
 * conversation. This used to happen inside the deep-query helper, which was
 * called three times per scrape, at a 300ms observer debounce — three full
 * document walks several times a second inside the user's Claude tab.
 *
 * Almost all of Claude's message markup is in the light DOM; this exists so a
 * future change to that does not silently blind the scraper.
 */
function collectShadowRoots(): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  try {
    for (const el of document.querySelectorAll('*')) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  } catch {
    // A hostile or exotic document; light DOM only.
  }
  return roots;
}

/** querySelectorAll across the light DOM plus any already-collected shadow roots. */
function queryAll(selector: string, shadowRoots: ShadowRoot[]): Element[] {
  const results: Element[] = [];
  try {
    results.push(...document.querySelectorAll(selector));
    for (const root of shadowRoots) {
      results.push(...root.querySelectorAll(selector));
    }
  } catch {
    // Invalid selector; treat as no match.
  }
  return results;
}

/**
 * `data-is-human-message` is a real data attribute carrying the role, so a match
 * is trustworthy. The second is a plausible secondary.
 *
 * A bare `[class*="message"]` tier was removed: it matches any element whose
 * class list happens to contain the substring, including navigation and
 * composer chrome, and whatever it caught became the model's context.
 */
const PRIMARY_SELECTOR = '[data-is-human-message]';
const FALLBACK_SELECTOR = '[class*="font-claude-message"] [class*="message"]';

function getRole(el: Element): 'user' | 'assistant' {
  const attr = el.getAttribute('data-is-human-message');
  if (attr === 'true') return 'user';
  if (attr === 'false') return 'assistant';
  if (
    el.classList?.toString().includes('font-claude-response-body') ||
    el.classList?.toString().includes('standard-markdown')
  )
    return 'assistant';
  const isUser =
    el.closest('[data-is-human-message="true"]') ??
    el.querySelector('[data-is-human-message="true"]') ??
    el.closest('[class*="user"]');
  return isUser ? 'user' : 'assistant';
}

/** Get text; for assistant, prefer standard-markdown or font-claude-response-body child (content may be nested) */
function getMessageContent(el: Element, role: 'user' | 'assistant'): string {
  const direct = getTextContent(el);
  if (direct) return direct;
  if (role !== 'assistant') return '';
  const fromChild =
    el.querySelector('[class*="standard-markdown"]') ??
    el.querySelector('[class*="font-claude-response-body"]');
  return (fromChild ? getTextContent(fromChild) : '') || '';
}

function isStreaming(el: Element): boolean {
  return !!(
    el.querySelector('[class*="typing"], [class*="streaming"], [aria-busy="true"]') ??
    (el.getAttribute('data-is-human-message') === 'false' &&
      !el.querySelector('button, [class*="copy"]'))
  );
}

function scrape(): ScrapedContext {
  // One walk per scrape, shared by every query below.
  const shadowRoots = collectShadowRoots();

  const allBlocks: { el: Element; role: 'user' | 'assistant' }[] = [];
  const seenEls = new Set<Element>();
  let quality: ScrapeQuality = 'primary';

  for (const sel of [PRIMARY_SELECTOR, FALLBACK_SELECTOR]) {
    const els = queryAll(sel, shadowRoots);
    if (els.length === 0) continue;

    for (const el of els) {
      if (el.closest(sel) !== el) continue; // skip nested
      if (seenEls.has(el)) continue;
      seenEls.add(el);
      allBlocks.push({ el, role: getRole(el) });
    }

    if (allBlocks.length > 0) {
      if (sel === FALLBACK_SELECTOR) {
        quality = 'fallback';
        log.warn('Claude: primary selector matched nothing; used fallback markup');
      }
      break;
    }
  }

  // Assistant content often lives in a standard-markdown child rather than on
  // the [data-is-human-message="false"] element itself, which may have no direct
  // text of its own.
  for (const el of queryAll('[class*="standard-markdown"]', shadowRoots)) {
    if (el.closest('[class*="standard-markdown"]') !== el || seenEls.has(el)) continue;
    seenEls.add(el);
    allBlocks.push({ el, role: 'assistant' as const });
  }

  const orderedBlocks = sortByDocumentPosition(allBlocks, (b) => b.el);

  const messages: ChatMessage[] = [];

  orderedBlocks.forEach(({ el, role }, i) => {
    const content = getMessageContent(el, role);
    if (!content) return;
    // Collapse only *consecutive* duplicates, which is what a re-rendering DOM
    // produces. Deduplicating globally silently deleted every later repeat of a
    // short reply like "Yes." — real messages, gone from the model's context.
    const previous = messages[messages.length - 1];
    if (previous && previous.role === role && previous.content === content) return;

    messages.push({
      id: messageId(content, i),
      role,
      content,
      isStreaming: role === 'assistant' ? isStreaming(el) : false,
    });
  });

  return createScrapedContext(
    'claude',
    window.location.href,
    messages,
    extractClaudeConversationId(),
    quality,
  );
}

export class ClaudeScraper implements ChatScraper {
  site = 'claude' as const;

  isMatch(url: string): boolean {
    return urlMatchesSite(url, this.site);
  }

  scrape(): ScrapedContext {
    return scrape();
  }

  observe(callback: (context: ScrapedContext) => void): () => void {
    const allSelectors = [
      PRIMARY_SELECTOR,
      FALLBACK_SELECTOR,
      '[class*="standard-markdown"]',
      '[class*="font-claude-response-body"]',
      '[data-is-human-message="true"]',
    ];
    let root: Element = document.body;
    for (const sel of allSelectors) {
      const first = document.querySelector(sel);
      if (first) {
        root = first.closest('main') ?? first.closest('[class*="conversation"]') ?? document.body;
        break;
      }
    }
    return createDOMObserver(root, () => this.scrape(), callback);
  }
}
