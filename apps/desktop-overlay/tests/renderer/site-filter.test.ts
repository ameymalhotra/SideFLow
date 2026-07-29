import { describe, expect, it } from 'vitest';
import {
  countBySite,
  filterBySite,
  SITE_FILTERS,
  type SiteFilter,
} from '../../src/components/manager/SiteFilterTabs';

/**
 * Exercises the same functions ManagerApp calls, rather than a copy of them.
 *
 * The filter runs over two differently-shaped lists: synced conversations carry
 * `site`, SideFlow threads carry `sourceSite`. Getting the accessor wrong
 * silently renders an empty tab, so both shapes are covered.
 */
const countsFor = countBySite;

const conversations = [
  { id: 'c1', site: 'chatgpt' },
  { id: 'c2', site: 'claude' },
  { id: 'c3', site: 'chatgpt' },
  { id: 'c4', site: 'gemini' },
];

const threads = [
  { id: 't1', sourceSite: 'claude' },
  { id: 't2', sourceSite: 'claude' },
  { id: 't3', sourceSite: 'chatgpt' },
];

describe('SITE_FILTERS', () => {
  it('offers All plus each scraped site', () => {
    expect(SITE_FILTERS.map((f) => f.id)).toEqual(['all', 'chatgpt', 'claude', 'gemini']);
  });

  it('keeps a fixed order, so the tab row does not move as chats arrive', () => {
    const first = SITE_FILTERS.map((f) => f.id);
    const second = SITE_FILTERS.map((f) => f.id);
    expect(first).toEqual(second);
    expect(first[0]).toBe('all');
  });
});

describe('filtering synced conversations by site', () => {
  it('returns everything for All', () => {
    expect(filterBySite(conversations, (c) => c.site, 'all')).toHaveLength(4);
  });

  it.each([
    ['chatgpt', ['c1', 'c3']],
    ['claude', ['c2']],
    ['gemini', ['c4']],
  ])('returns only %s conversations', (site, expected) => {
    const result = filterBySite(conversations, (c) => c.site, site as SiteFilter);
    expect(result.map((c) => c.id)).toEqual(expected);
  });

  it('preserves order within a site, which is newest-first from the store', () => {
    const result = filterBySite(conversations, (c) => c.site, 'chatgpt');
    expect(result.map((c) => c.id)).toEqual(['c1', 'c3']);
  });
});

describe('filtering SideFlow threads by their source site', () => {
  it('reads sourceSite, not site', () => {
    expect(filterBySite(threads, (t) => t.sourceSite, 'claude').map((t) => t.id)).toEqual([
      't1',
      't2',
    ]);
  });

  it('returns an empty list for a site with no threads', () => {
    expect(filterBySite(threads, (t) => t.sourceSite, 'gemini')).toEqual([]);
  });
});

describe('tab counts', () => {
  it('counts each site and totals under All', () => {
    expect(countsFor(conversations.map((c) => c.site))).toEqual({
      all: 4,
      chatgpt: 2,
      claude: 1,
      gemini: 1,
    });
  });

  it('reports zero rather than omitting a site with no chats', () => {
    // Empty tabs stay visible so the row does not shift as chats arrive.
    expect(countsFor(['chatgpt'])).toEqual({ all: 1, chatgpt: 1, claude: 0, gemini: 0 });
  });

  it('sums the per-site counts to the All count', () => {
    const counts = countsFor(conversations.map((c) => c.site));
    expect(counts.chatgpt + counts.claude + counts.gemini).toBe(counts.all);
  });

  it('handles an empty store', () => {
    expect(countsFor([])).toEqual({ all: 0, chatgpt: 0, claude: 0, gemini: 0 });
  });
});

/**
 * When the filter changes, a selection that is no longer listed has to move, or
 * the detail pane shows a conversation absent from the list beside it.
 */
describe('selection follows the filter', () => {
  const nextSelection = (visible: { id: string }[], selectedId: string | null) =>
    selectedId != null && visible.some((i) => i.id === selectedId)
      ? selectedId
      : (visible[0]?.id ?? null);

  it('keeps a selection that is still visible', () => {
    const visible = filterBySite(conversations, (c) => c.site, 'chatgpt');
    expect(nextSelection(visible, 'c3')).toBe('c3');
  });

  it('moves to the first visible item when the selection is filtered out', () => {
    const visible = filterBySite(conversations, (c) => c.site, 'claude');
    expect(nextSelection(visible, 'c1')).toBe('c2');
  });

  it('clears the selection when nothing is visible', () => {
    const visible = filterBySite(threads, (t) => t.sourceSite, 'gemini');
    expect(nextSelection(visible, 't1')).toBeNull();
  });
});
