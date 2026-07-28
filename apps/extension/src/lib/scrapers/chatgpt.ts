import { log } from '../log';
import { urlMatchesSite } from '../sites';
import { createDOMObserver, createScrapedContext, getTextContent, messageId } from './base';
import { extractChatGptConversationId } from './conversation-id';
import type { ChatMessage, ChatScraper, ScrapedContext, ScrapeQuality } from './types';

/**
 * `data-message-author-role` is a genuine OpenAI data attribute carrying the
 * role, and is by far the most stable hook on the page. The conversation-turn
 * testid is a reasonable secondary.
 *
 * A third tier matching `[class*="group"][class*="message"]` was removed: those
 * are Tailwind class fragments that match arbitrary page furniture, and anything
 * it caught was handed to the model as the user's conversation.
 */
const PRIMARY_SELECTOR = '[data-message-author-role]';
const FALLBACK_SELECTOR = '[data-testid^="conversation-turn"]';

const CONTENT_SELECTORS = {
  user: ['.whitespace-pre-wrap', '[data-message-author-role="user"]'],
  assistant: ['.markdown', '.prose', '[data-message-author-role="assistant"]'],
};

function getMessageContent(el: Element, role: 'user' | 'assistant'): string {
  const selectors = CONTENT_SELECTORS[role];
  for (const sel of selectors) {
    const contentEl = el.querySelector(sel);
    if (contentEl) return getTextContent(contentEl);
  }
  return getTextContent(el);
}

/**
 * Detect streaming from a positive signal.
 *
 * This used to infer it from the *absence* of a copy button, so every finished
 * assistant message whose action bar had not rendered yet — and every message at
 * all, if the action-bar markup ever changed — was reported as mid-stream.
 */
function isStreaming(messageEl: Element): boolean {
  if (messageEl.getAttribute('data-message-author-role') !== 'assistant') return false;
  if (messageEl.querySelector('.result-streaming, [data-is-streaming="true"]')) return true;
  // The composer swaps Send for Stop while a response is being generated.
  return Boolean(document.querySelector('[data-testid="stop-button"]'));
}

export class ChatGPTScraper implements ChatScraper {
  site = 'chatgpt' as const;

  isMatch(url: string): boolean {
    return urlMatchesSite(url, this.site);
  }

  scrape(): ScrapedContext {
    const messages: ChatMessage[] = [];
    let quality: ScrapeQuality = 'primary';

    for (const sel of [PRIMARY_SELECTOR, FALLBACK_SELECTOR]) {
      const els = document.querySelectorAll(sel);
      if (els.length > 0) {
        if (sel === FALLBACK_SELECTOR) {
          quality = 'fallback';
          log.warn('ChatGPT: primary selector matched nothing; used fallback markup');
        }
        els.forEach((el, i) => {
          const roleAttr = el.getAttribute('data-message-author-role');
          const role =
            roleAttr === 'user' || roleAttr === 'assistant'
              ? roleAttr
              : el.querySelector('[data-message-author-role="user"]')
                ? 'user'
                : 'assistant';
          const content = getMessageContent(el, role);
          if (content) {
            messages.push({
              id: messageId(content, i),
              role,
              content,
              isStreaming: role === 'assistant' ? isStreaming(el) : false,
            });
          }
        });
        break;
      }
    }

    return createScrapedContext(
      this.site,
      window.location.href,
      messages,
      extractChatGptConversationId(),
      quality,
    );
  }

  observe(callback: (context: ScrapedContext) => void): () => void {
    const root = document.querySelector('main') ?? document.documentElement;
    return createDOMObserver(root, () => this.scrape(), callback);
  }
}
