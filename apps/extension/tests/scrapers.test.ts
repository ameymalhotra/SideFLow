import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ChatGPTScraper, ClaudeScraper, GeminiScraper } from '../src/lib/scrapers';
import type { ChatScraper, ScrapedContext } from '../src/lib/scrapers/types';
import type { Site } from '../src/lib/sites';
import { countSelectorCalls, withDom } from './helpers/dom';

const fixtureRoot = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

const SITES: Record<Site, { scraper: () => ChatScraper; url: string }> = {
  chatgpt: { scraper: () => new ChatGPTScraper(), url: 'https://chatgpt.com/c/fixture-conv-id' },
  claude: {
    scraper: () => new ClaudeScraper(),
    url: 'https://claude.ai/chat/00000000-0000-4000-8000-000000000001',
  },
  gemini: { scraper: () => new GeminiScraper(), url: 'https://gemini.google.com/app/fixtureid' },
};

const listFixtures = (site: Site): string[] => {
  try {
    return readdirSync(join(fixtureRoot, site))
      .filter((f) => f.endsWith('.html'))
      .sort();
  } catch {
    return [];
  }
};

const scrapeFixture = (site: Site, file: string): ScrapedContext => {
  const html = readFileSync(join(fixtureRoot, site, file), 'utf8');
  const { scraper, url } = SITES[site];
  return withDom(html, url, () => scraper().scrape());
};

/** Drop volatile fields so a snapshot diff shows meaning, not churn. */
const normalize = (ctx: ScrapedContext) => ({
  site: ctx.site,
  conversationId: ctx.conversationId ?? null,
  scrapeQuality: ctx.scrapeQuality,
  // `id` is index+hash(content), so it changes whenever anything before it does
  // and makes diffs unreadable. Role and content are what matter.
  messages: ctx.messages.map((m) => ({ role: m.role, content: m.content })),
});

const siteIds = Object.keys(SITES) as Site[];

describe.each(siteIds)('%s scraper', (site) => {
  const conversationFixtures = listFixtures(site).filter((f) => !f.includes('empty'));
  const emptyFixtures = listFixtures(site).filter((f) => f.includes('empty'));

  it('has at least one fixture', () => {
    expect(listFixtures(site).length).toBeGreaterThan(0);
  });

  describe.each(conversationFixtures)('%s', (file) => {
    const ctx = () => scrapeFixture(site, file);

    // 1. Golden snapshot. Regenerate with `vitest -u`, but the diff must appear
    //    in the PR so a reviewer sees what changed.
    it('matches its golden snapshot', async () => {
      await expect(JSON.stringify(normalize(ctx()), null, 2)).toMatchFileSnapshot(
        join(fixtureRoot, '__snapshots__', `${site}-${file}.json`),
      );
    });

    /*
     * 2. Invariants that do not depend on exact text. These are what catch a
     *    scraper that returns garbage even when someone has carelessly blessed a
     *    bad snapshot with `-u`.
     */
    describe('invariants', () => {
      it('captures more than one message', () => {
        expect(ctx().messages.length).toBeGreaterThan(1);
      });

      it('reports primary quality, meaning the stable selectors matched', () => {
        expect(ctx().scrapeQuality).toBe('primary');
      });

      it('starts with the user and alternates roles', () => {
        const roles = ctx().messages.map((m) => m.role);
        expect(roles[0]).toBe('user');
        for (let i = 1; i < roles.length; i++) {
          expect(roles[i], `roles should alternate at index ${i}`).not.toBe(roles[i - 1]);
        }
      });

      it('has no empty or whitespace-only content', () => {
        for (const m of ctx().messages) {
          expect(m.content.trim().length).toBeGreaterThan(0);
        }
      });

      // Gemini prefixes the user's turn with a visually-hidden label. Stripping
      // it by matching the English string broke every other locale.
      it('does not leak a screen-reader prefix into message content', () => {
        for (const m of ctx().messages) {
          expect(m.content).not.toMatch(/^\s*You said/i);
        }
      });

      // Global dedupe silently deleted the later repeats of a short reply.
      it('keeps repeated short messages that are not consecutive', () => {
        const contents = ctx().messages.map((m) => m.content);
        const repeated = contents.filter((c) => c === 'Yes.');
        if (repeated.length > 0) {
          expect(repeated.length).toBeGreaterThan(1);
        }
      });

      it('collapses consecutive duplicates', () => {
        const messages = ctx().messages;
        for (let i = 1; i < messages.length; i++) {
          const same =
            messages[i].role === messages[i - 1].role &&
            messages[i].content === messages[i - 1].content;
          expect(same, `consecutive duplicate at index ${i}`).toBe(false);
        }
      });

      it('extracts a conversation id from the URL', () => {
        expect(ctx().conversationId).toBeTruthy();
      });

      it('does not scrape composer or navigation chrome', () => {
        const joined = ctx()
          .messages.map((m) => m.content)
          .join('\n');
        for (const chrome of ['Send message', 'Message ChatGPT', 'Chat history', 'Recents']) {
          expect(joined).not.toContain(chrome);
        }
      });
    });

    /*
     * 3. Cost. Claude's shadow-root walk used to run a full-document
     *    querySelectorAll('*') three times per scrape, at a 300ms observer
     *    debounce, inside the user's tab.
     */
    it('stays within its selector-call budget', () => {
      const html = readFileSync(join(fixtureRoot, site, file), 'utf8');
      const { scraper, url } = SITES[site];
      const calls = withDom(html, url, () => countSelectorCalls(() => scraper().scrape()).calls);
      expect(calls).toBeLessThanOrEqual(40);
    });
  });

  /*
   * 4. The negative case. A logged-out or empty page still has navigation and
   *    composer markup, and an over-broad selector will happily scrape it.
   */
  describe.each(emptyFixtures)('%s (negative)', (file) => {
    it('returns no messages rather than scraping page chrome', () => {
      expect(scrapeFixture(site, file).messages).toEqual([]);
    });

    it('reports quality "none" so the UI can say the capture failed', () => {
      expect(scrapeFixture(site, file).scrapeQuality).toBe('none');
    });

    it('does not throw', () => {
      expect(() => scrapeFixture(site, file)).not.toThrow();
    });
  });
});

/**
 * Enforced by a test rather than stated in CAPTURE.md, because a rule in a
 * document does not stop a repo from growing a 40 MB fixture directory.
 */
describe('fixture budget', () => {
  const MAX_FILE_KB = 250;
  const MAX_TOTAL_KB = 2048;
  const MAX_PER_SITE = 4; // 3 conversation fixtures + 1 negative

  it.each(siteIds)('%s keeps every fixture under the per-file budget', (site) => {
    for (const file of listFixtures(site)) {
      const kb = statSync(join(fixtureRoot, site, file)).size / 1024;
      expect(kb, `${site}/${file} is ${kb.toFixed(0)}KB`).toBeLessThanOrEqual(MAX_FILE_KB);
    }
  });

  it.each(siteIds)('%s has no more than %i fixtures', (site) => {
    expect(listFixtures(site).length).toBeLessThanOrEqual(MAX_PER_SITE);
  });

  it('keeps the whole fixture directory small enough to clone comfortably', () => {
    const totalKb =
      siteIds.reduce(
        (total, site) =>
          total +
          listFixtures(site).reduce((sum, f) => sum + statSync(join(fixtureRoot, site, f)).size, 0),
        0,
      ) / 1024;
    expect(totalKb).toBeLessThanOrEqual(MAX_TOTAL_KB);
  });
});
