import { AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { MenuRow, MenuSurface } from './OverlayMenu';

interface ContextPickerProps {
  conversations: CapturedConversation[];
  activeConversationId: string | null;
  label: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

/**
 * The "N synced" chip in the panel header, which doubles as the picker for which
 * synced browser chat the overlay asks about. Falls back to a static chip when
 * there is nothing (or only one chat) to choose from.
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

  const chipClass =
    'flex h-[20px] shrink-0 items-center gap-hug rounded-dot bg-surface-3 px-row font-mono text-mono-sm text-text-secondary';
  const count = conversations.length;
  const chipLabel = count > 0 ? `${count} synced` : 'none synced';

  if (count <= 1) {
    return (
      <div data-no-window-drag className={chipClass} title={label}>
        {chipLabel}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative shrink-0" data-no-window-drag>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`${chipClass} outline-none transition-colors duration-tint ease-linear hover:bg-border focus-visible:text-text-primary`}
        onClick={onToggle}
        title={label}
      >
        {chipLabel}
        <ChevronDown
          size={10}
          strokeWidth={2.25}
          className={`shrink-0 text-text-muted transition-transform duration-tint ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {open ? (
          <MenuSurface
            id={listId}
            label="Synced conversations"
            className="right-0 top-full mt-hug max-h-[min(220px,42vh)] w-[280px] max-w-[calc(100vw-24px)] origin-top"
          >
            {conversations.map((conversation, i) => {
              const active = conversation.id === activeConversationId;
              return (
                <MenuRow
                  key={conversation.id}
                  selected={active}
                  divided={i < conversations.length - 1}
                  onClick={() => {
                    if (!active) void window.electronAPI?.setActiveConversation?.(conversation.id);
                    onClose();
                  }}
                >
                  <span
                    className={`flex-1 truncate text-label ${active ? 'text-text-primary' : 'text-text-secondary'}`}
                  >
                    {conversation.site} — {conversation.lastMessagePreview || 'No messages yet'}
                  </span>
                  <span className="shrink-0 font-mono text-mono-sm text-text-muted">
                    {conversation.messageCount}
                  </span>
                </MenuRow>
              );
            })}
          </MenuSurface>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
