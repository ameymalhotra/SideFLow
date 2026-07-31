import { LayoutDashboard, MessageSquareText, type Orbit, Settings } from 'lucide-react';
import { formatTimestamp } from '../../lib/format';
import { cn, StatusDot } from '../ui';
import { extensionTone } from './ExtensionDiagnostics';
import type { TabId } from './types';

export const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: typeof Orbit;
}> = [
  { id: 'home', label: 'Home', icon: LayoutDashboard },
  { id: 'chats', label: 'Chats', icon: MessageSquareText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

type Props = {
  activeTab: TabId;
  setActiveTab: (id: TabId) => void;
  desktopState: DesktopState;
};

/**
 * Nav plus live bridge status. Selection is the 2px accent bar at the left edge
 * and a heavier label — never a fill, which is what hover owns.
 */
export function MainAppSidebar({ activeTab, setActiveTab, desktopState }: Props) {
  return (
    <aside className="flex min-h-0 flex-col justify-between overflow-hidden rounded-card border border-border bg-surface-2 p-group">
      <nav className="flex flex-col gap-hair">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex h-md items-center gap-pair rounded-control border border-transparent px-pair text-left',
                'text-label outline-none transition-colors duration-tint ease-linear',
                'focus-visible:border-accent',
                active
                  ? 'bg-surface-3 font-[560] text-text-primary'
                  : 'text-text-secondary hover:bg-surface-3 hover:text-text-primary',
              )}
              onClick={() => setActiveTab(id)}
            >
              {active ? (
                <span aria-hidden className="absolute inset-y-[6px] left-0 w-[2px] bg-accent" />
              ) : null}
              <Icon size={14} strokeWidth={2} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col gap-hair rounded-field border border-border bg-surface-1 p-group">
        <div className="flex items-center gap-pair">
          <StatusDot tone={extensionTone(desktopState.extension)} />
          <span className="font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
            Extension
          </span>
        </div>
        <span className="text-label text-text-primary">
          {desktopState.extension.connected ? 'Connected' : 'Waiting'}
        </span>
        <span className="font-mono text-mono-sm text-text-muted">
          {formatTimestamp(desktopState.extension.lastSeenAt)}
        </span>
      </div>
    </aside>
  );
}
