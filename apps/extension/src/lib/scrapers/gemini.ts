import { log } from '../log';
import { urlMatchesSite } from '../sites';
import {
  createDOMObserver,
  createScrapedContext,
  getTextContent,
  messageId,
  sortByDocumentPosition,
} from './base';
import { extractGeminiConversationId } from './conversation-id';
import type { ChatMessage, ChatScraper, ScrapedContext, ScrapeQuality } from './types';

/*
 * Gemini has no stable public data attributes for message roles, so these are
 * the least-bad structural hooks available. They are deliberately narrow.
 *
 * A previous version shotgunned 24 selectors including `[class*="query"]`,
 * `[class*="human"]` and `[class*="assistant"]`. Those match arbitrary Tailwind
 * fragments and page chrome, and whatever they caught was handed to the model as
 * the user's conversation. Broad selectors do not degrade gracefully here — they
 * fail loudly in the model's output instead of in ours.
 */

/** Stable enough to treat a match as trustworthy. */
const USER_SELECTORS_PRIMARY = ['[data-user-query]', '.query-content', '[data-query-text]'];
const ASSISTANT_SELECTORS_PRIMARY = [
  '[id^="model-response-message-content"]',
  '.markdown-main-panel',
];

/** Plausible, but a match means the markup has moved and we should say so. */
// Not [class*="query-content"]: it also matches the sidebar's
// .query-content-preview, i.e. the titles of other conversations.
const USER_SELECTORS_FALLBACK = ['[class*="user-query"]'];
const ASSISTANT_SELECTORS_FALLBACK = [
  '[class*="markdown-main-panel"]',
  '[class*="model-response"]',
];

/**
 * Gemini prefixes the user's turn with a visually-hidden "You said" label, which
 * is part of the accessible name rather than the message. Strip it structurally
 * — the previous approach matched the English string, so every non-English UI
 * had "You said" (or its local equivalent) glued to the front of every question.
 */
function textWithoutScreenReaderPrefix(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  for (const hidden of clone.querySelectorAll('.sr-only, [aria-hidden="true"], [hidden]')) {
    hidden.remove();
  }
  return getTextContent(clone);
}

function findMessages(
  container: Element,
  userSelectors: string[],
  assistantSelectors: string[],
): ChatMessage[] {
  const messages: ChatMessage[] = [];
  let index = 0;

  const userEls = container.querySelectorAll(userSelectors.join(', '));
  const assistantEls = container.querySelectorAll(assistantSelectors.join(', '));

  const rawBlocks: { el: Element; role: 'user' | 'assistant' }[] = [];
  for (const el of userEls) rawBlocks.push({ el, role: 'user' });
  for (const el of assistantEls) rawBlocks.push({ el, role: 'assistant' });

  // Keep only the outermost match of each nesting chain. Gemini's response
  // container and its .markdown-main-panel child both match, which otherwise
  // yields every assistant message twice.
  const matched = rawBlocks.map((b) => b.el);
  const outermost = rawBlocks.filter(
    ({ el }) => !matched.some((other) => other !== el && other.contains(el)),
  );

  const allBlocks = sortByDocumentPosition(outermost, (b) => b.el);

  const seen = new Set<Element>();
  for (const { el, role } of allBlocks) {
    if (seen.has(el)) continue;
    seen.add(el);
    const content = role === 'user' ? textWithoutScreenReaderPrefix(el) : getTextContent(el);
    if (content) {
      const isStreaming =
        role === 'assistant' &&
        (el.getAttribute('aria-busy') === 'true' ||
          !!el.querySelector('[class*="loading"], [class*="streaming"], [aria-busy="true"]'));
      messages.push({
        id: messageId(content, index++),
        role,
        content,
        isStreaming,
      });
    }
  }

  return messages;
}

export class GeminiScraper implements ChatScraper {
  site = 'gemini' as const;

  isMatch(url: string): boolean {
    return urlMatchesSite(url, this.site);
  }

  scrape(): ScrapedContext {
    // Scope to the conversation, not the whole body. The sidebar lists previous
    // conversations using markup that looks a lot like a user query, and a
    // body-wide search scraped those titles as messages.
    const root =
      document.querySelector('[class*="conversation-container"]') ??
      document.querySelector('main') ??
      document.body;

    let quality: ScrapeQuality = 'primary';
    let messages = findMessages(root, USER_SELECTORS_PRIMARY, ASSISTANT_SELECTORS_PRIMARY);

    if (messages.length === 0) {
      quality = 'fallback';
      messages = findMessages(
        root,
        [...USER_SELECTORS_PRIMARY, ...USER_SELECTORS_FALLBACK],
        [...ASSISTANT_SELECTORS_PRIMARY, ...ASSISTANT_SELECTORS_FALLBACK],
      );
      if (messages.length > 0) {
        log.warn('Gemini: primary selectors matched nothing; used fallback markup');
      }
    }

    return createScrapedContext(
      this.site,
      window.location.href,
      messages,
      extractGeminiConversationId(),
      quality,
    );
  }

  observe(callback: (context: ScrapedContext) => void): () => void {
    const root =
      document.querySelector('[class*="conversation"]') ??
      document.querySelector('main') ??
      document.body;
    return createDOMObserver(root, () => this.scrape(), callback);
  }
}
