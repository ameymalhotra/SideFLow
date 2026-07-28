import { AnimatePresence, motion } from 'framer-motion';
import { History, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { easeOut } from '../../lib/motion';

interface ThreadSwitcherProps {
  threads: SideflowChat[];
  activeThreadId: string | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSwitch: (chatId: string) => void;
  onDelete: (chatId: string) => void;
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  return `${day}d ago`;
}

/**
 * Header dropdown that lists every follow-up thread for the active conversation
 * and lets the user switch between or delete them. Hidden when there is nothing
 * to switch to (zero or one thread).
 */
export function ThreadSwitcher({
  threads,
  activeThreadId,
  open,
  onToggle,
  onClose,
  onSwitch,
  onDelete,
}: ThreadSwitcherProps) {
  const listId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose]);

  // The active thread may be a brand-new "pending" chat that has no persisted
  // record yet — surface it as its own entry so the user can still switch back
  // to an older thread (and see which one is current).
  const activeIsPending = activeThreadId != null && !threads.some((t) => t.id === activeThreadId);
  const items = activeIsPending
    ? [
        {
          id: activeThreadId,
          title: 'New chat',
          lastMessagePreview: '',
          updatedAt: null as number | null,
        },
        ...threads,
      ]
    : threads.map((t) => ({
        id: t.id,
        title: t.title,
        lastMessagePreview: t.lastMessagePreview,
        updatedAt: t.updatedAt,
      }));

  if (items.length <= 1) return null;

  return (
    <div ref={ref} className="relative inline-block" data-no-window-drag>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className="ring-focus-soft grid h-8 w-8 place-items-center rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-text-2)] transition-all duration-200 ease-out hover:border-white/25 hover:bg-white/15 hover:text-[color:var(--sf-text)]"
        aria-label="Switch follow-up thread"
        title="Follow-up threads"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
      >
        <History size={14} />
      </button>

      {/*
        The menu is anchored to the history button (leftmost of three header
        buttons), so it's shifted right past the new-chat + close buttons
        (2×32px + 2×6px gap = 76px) to align its right edge with the panel's
        right padding, then spans the panel width minus its 1.25rem side padding.
      */}
      <AnimatePresence>
        {open ? (
          <motion.div
            id={listId}
            role="listbox"
            tabIndex={-1}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={easeOut}
            className="absolute right-[-76px] top-full z-40 mt-1 max-h-[min(260px,46vh)] w-[calc(100vw-2.5rem)] max-w-[calc(100vw-2.5rem)] origin-top overflow-y-auto rounded-xl border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-pop)] p-1 shadow-[var(--sf-shadow-soft)] backdrop-blur-md scrollbar-hide"
          >
            {items.map((thread) => {
              const active = thread.id === activeThreadId;
              const isPending = thread.updatedAt == null;
              return (
                <div
                  key={thread.id}
                  role="option"
                  aria-selected={active}
                  className={`group flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 ${
                    active ? 'bg-white/[0.07]' : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      if (!active) onSwitch(thread.id);
                      onClose();
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-meta font-medium text-[color:var(--sf-text-2)]">
                        {thread.title || 'Untitled thread'}
                      </span>
                      <span className="shrink-0 text-nano text-[color:var(--sf-muted)]">
                        {isPending ? 'current' : relativeTime(thread.updatedAt as number)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-micro leading-snug text-[color:var(--sf-muted)]">
                      {thread.lastMessagePreview || 'No messages yet'}
                    </div>
                  </button>
                  {isPending ? null : (
                    <button
                      type="button"
                      aria-label="Delete thread"
                      title="Delete thread"
                      className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded text-[color:var(--sf-muted)] opacity-0 transition-opacity duration-150 hover:text-red-400 group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(thread.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
