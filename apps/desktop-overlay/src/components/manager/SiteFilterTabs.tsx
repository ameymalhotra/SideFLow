export type SiteFilter = 'all' | 'chatgpt' | 'claude' | 'gemini';

/**
 * The three scraped sites, in a fixed order.
 *
 * Deliberately not derived from whatever happens to be in the store: a tab row
 * that reorders or changes width as conversations arrive is hard to aim at.
 */
export const SITE_FILTERS: { id: SiteFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
];

/**
 * Filter a list by originating site.
 *
 * Exported so ManagerApp and the tests exercise the same code. The two lists are
 * shaped differently — synced conversations carry `site`, SideFlow threads carry
 * `sourceSite` — so the accessor is a parameter; getting it wrong silently
 * renders an empty tab.
 */
export function filterBySite<T>(items: T[], siteOf: (item: T) => string, filter: SiteFilter): T[] {
  return filter === 'all' ? items : items.filter((item) => siteOf(item) === filter);
}

/** Per-tab counts. Sites with none still report 0 rather than being omitted. */
export function countBySite(sites: string[]): Record<SiteFilter, number> {
  return {
    all: sites.length,
    chatgpt: sites.filter((s) => s === 'chatgpt').length,
    claude: sites.filter((s) => s === 'claude').length,
    gemini: sites.filter((s) => s === 'gemini').length,
  };
}

interface Props {
  value: SiteFilter;
  counts: Record<SiteFilter, number>;
  onChange: (next: SiteFilter) => void;
}

export function SiteFilterTabs({ value, counts, onChange }: Props) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter chats by site">
      {SITE_FILTERS.map(({ id, label }) => {
        const count = counts[id] ?? 0;
        const selected = value === id;
        // Empty tabs stay visible but read as empty, so the row does not shift
        // as conversations arrive and the counts stay informative.
        const empty = count === 0 && id !== 'all';
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={`inline-flex h-[20px] items-center gap-row rounded-dot border border-transparent px-pair text-label outline-none transition-colors duration-tint ease-linear focus-visible:border-accent ${
              selected
                ? 'bg-surface-3 font-[560] text-text-primary'
                : empty
                  ? 'text-text-muted hover:bg-surface-3'
                  : 'text-text-secondary hover:bg-surface-3 hover:text-text-primary'
            }`}
            onClick={() => onChange(id)}
          >
            {label}
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                selected ? 'text-text-secondary' : 'text-text-muted'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
