import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { easeOut } from '../../lib/motion';

interface ContextPickerProps {
  conversations: CapturedConversation[];
  activeConversationId: string | null;
  label: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

const pillClass =
  'inline-flex max-w-full items-center gap-2 rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] px-3 py-1.5 text-meta text-[color:var(--sf-text-2)]';

/**
 * Context badge that doubles as a picker for which synced browser chat the
 * overlay asks about. Selecting one calls `setActiveConversation`. Falls back
 * to a static badge when there is nothing (or only one chat) to choose from.
 */
export function ContextPicker({
  conversations,
  activeConversationId,
  label,
  open,
  onToggle,
  onClose,
}: ContextPickerProps) {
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

  if (conversations.length <= 1) {
    return (
      <div data-no-window-drag className={pillClass} title={label}>
        <span className="shrink-0 uppercase tracking-[0.12em] text-[color:var(--sf-muted)]">
          Context
        </span>
        <span className="truncate text-[color:var(--sf-text-2)]">{label}</span>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative z-30 inline-block max-w-full" data-no-window-drag>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`${pillClass} transition-colors duration-150 hover:border-white/25`}
        onClick={onToggle}
        title={label}
      >
        <span className="shrink-0 uppercase tracking-[0.12em] text-[color:var(--sf-muted)]">
          Context
        </span>
        <span className="min-w-0 truncate text-[color:var(--sf-text-2)]">{label}</span>
        <ChevronDown
          size={11}
          className={`shrink-0 opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2.25}
        />
      </button>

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
            className="absolute left-0 top-full z-40 mt-1 max-h-[min(220px,42vh)] w-max min-w-[12rem] max-w-[min(300px,calc(100vw-2.5rem))] origin-top overflow-y-auto rounded-xl border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-pop)] p-1 shadow-[var(--sf-shadow-soft)] backdrop-blur-md scrollbar-hide"
          >
            {conversations.map((conversation) => {
              const active = conversation.id === activeConversationId;
              return (
                <button
                  key={conversation.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={
                    active
                      ? 'block w-full rounded-lg bg-white/[0.07] px-2.5 py-1.5 text-left'
                      : 'block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.05]'
                  }
                  onClick={() => {
                    if (!active) void window.electronAPI?.setActiveConversation?.(conversation.id);
                    onClose();
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-micro font-semibold uppercase tracking-[0.12em] text-[color:var(--sf-muted)]">
                      {conversation.site}
                    </span>
                    <span className="shrink-0 text-nano text-[color:var(--sf-muted)]">
                      {conversation.messageCount} msg
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-meta leading-snug text-[color:var(--sf-text-2)]">
                    {conversation.lastMessagePreview || 'No messages yet'}
                  </div>
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
