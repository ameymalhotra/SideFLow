import { X } from 'lucide-react';
import { cn } from '../ui';

interface ThreadSwitcherProps {
  threads: SideflowChat[];
  activeThreadId: string | null;
  onSwitch: (chatId: string) => void;
  onDelete: (chatId: string) => void;
}

/**
 * The 28px thread strip beneath the header. In the reference this is a row of
 * tabs, not the header dropdown it used to be: with a 380px panel the threads
 * are few and short, and a strip shows which ones exist without a click.
 *
 * It renders only when a second thread exists — the empty and disconnected
 * states drop it and gain the 28px, which is why the panel can stay at a fixed
 * 488 with the message area as the only scroller.
 */
export function ThreadSwitcher({
  threads,
  activeThreadId,
  onSwitch,
  onDelete,
}: ThreadSwitcherProps) {
  // The active thread may be a brand-new "pending" chat with no persisted record
  // yet — surface it as its own tab so the user can still switch back to an
  // older thread (and see which one is current).
  const activeIsPending = activeThreadId != null && !threads.some((t) => t.id === activeThreadId);
  const items = activeIsPending
    ? [{ id: activeThreadId, title: 'New chat', pending: true }, ...threads.map(toItem)]
    : threads.map(toItem);

  if (items.length <= 1) return null;

  return (
    <div
      data-no-window-drag
      className="scrollbar-hide flex h-sm shrink-0 items-center gap-hair overflow-x-auto border-b border-border bg-surface-1 px-pair"
    >
      {items.map((thread) => {
        const active = thread.id === activeThreadId;
        return (
          <div
            key={thread.id}
            className={cn(
              'group flex h-[20px] shrink-0 items-center gap-hair rounded-dot pl-pair',
              'transition-colors duration-tint ease-linear',
              active ? 'bg-border' : 'hover:bg-surface-2',
              thread.pending ? 'pr-pair' : 'pr-hair',
            )}
          >
            <button
              type="button"
              onClick={() => {
                if (!active) onSwitch(thread.id);
              }}
              title={thread.title || 'Untitled thread'}
              className={cn(
                'max-w-[120px] truncate text-label outline-none',
                active ? 'font-[560] text-text-primary' : 'text-text-secondary',
              )}
            >
              {thread.title || 'Untitled thread'}
            </button>
            {!thread.pending && (
              <button
                type="button"
                aria-label={`Delete ${thread.title || 'thread'}`}
                title="Delete thread"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(thread.id);
                }}
                className={cn(
                  'grid h-[14px] w-[14px] shrink-0 place-items-center rounded-[2px] opacity-0',
                  'text-text-muted outline-none transition-colors duration-tint ease-linear',
                  'hover:text-danger focus-visible:opacity-100 group-hover:opacity-100',
                )}
              >
                <X size={10} strokeWidth={2.5} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function toItem(t: SideflowChat) {
  return { id: t.id, title: t.title, pending: false };
}
