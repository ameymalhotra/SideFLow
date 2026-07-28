import type { Site } from '../sites';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isStreaming?: boolean;
}

/**
 * How much to trust this scrape.
 *
 * - `primary`  — matched the site's stable, semantic markers.
 * - `fallback` — matched a secondary selector. The content is probably right but
 *   the site has changed; the UI warns and the user can report it.
 * - `none`     — nothing matched. No context, rather than wrong context.
 *
 * A wrong scrape is worse than no scrape: the text is handed to the model as
 * "THE CONVERSATION", so page chrome captured by an over-broad selector produces
 * confidently wrong answers and the user blames the model. This field is what
 * turns that silent failure into a reportable one.
 */
export type ScrapeQuality = 'primary' | 'fallback' | 'none';

export interface ScrapedContext {
  site: Site;
  url: string;
  conversationId?: string;
  messages: ChatMessage[];
  scrapedAt: number;
  scrapeQuality: ScrapeQuality;
}

export interface ChatScraper {
  site: Site;
  isMatch(url: string): boolean;
  scrape(): ScrapedContext;
  observe(callback: (context: ScrapedContext) => void): () => void;
}
