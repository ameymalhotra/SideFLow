import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { easeOut } from '../../lib/motion';

interface ModelSelectorProps {
  models: ConnectedModel[];
  selectedId: string | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

/** Footer model picker for the overlay. Open state is controlled by the panel. */
export function ModelSelector({ models, selectedId, open, onToggle, onClose }: ModelSelectorProps) {
  const listId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const selectedLabel =
    models.find((item) => item.id === selectedId)?.label ?? 'No model connected';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onClose]);

  return (
    <div ref={ref} className="relative z-20 shrink-0" data-no-window-drag>
      <button
        type="button"
        disabled={models.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className="inline-flex max-w-[min(200px,46vw)] items-center gap-0.5 rounded-md border border-white/12 bg-black/15 px-1.5 py-0.5 text-left text-nano font-medium leading-tight text-[color:var(--sf-text-2)] shadow-none backdrop-blur-sm transition-[border-color,background-color] duration-150 hover:border-white/18 hover:bg-black/22 disabled:cursor-default disabled:opacity-50"
        onClick={() => {
          if (models.length === 0) return;
          onToggle();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open && models.length > 0) {
            e.preventDefault();
            onToggle();
          }
        }}
        title={selectedLabel}
      >
        <span className="min-w-0 truncate tracking-wide">{selectedLabel}</span>
        <ChevronDown
          size={10}
          className={`shrink-0 opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2.25}
        />
      </button>

      <AnimatePresence>
        {open && models.length > 0 ? (
          <motion.div
            id={listId}
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={easeOut}
            className="absolute bottom-full right-0 z-40 mb-0.5 max-h-[min(180px,38vh)] w-max min-w-[7.5rem] max-w-[min(240px,calc(100vw-3rem))] origin-bottom overflow-y-auto rounded-lg border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-pop)] py-0.5 shadow-[var(--sf-shadow-soft)] backdrop-blur-md scrollbar-hide"
            role="listbox"
            tabIndex={-1}
            onKeyDown={(e) => {
              const i = models.findIndex((m) => m.id === selectedId);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = models[Math.min(i + 1, models.length - 1)];
                if (next) window.electronAPI?.setSelectedModel?.(next.id);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const next = models[Math.max(i - 1, 0)];
                if (next) window.electronAPI?.setSelectedModel?.(next.id);
              }
            }}
          >
            {models.map((model) => {
              const active = model.id === selectedId;
              return (
                <button
                  key={model.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={
                    active
                      ? 'block w-full whitespace-nowrap bg-white/[0.07] px-2 py-1 text-left text-micro leading-snug text-[color:var(--sf-text)]'
                      : 'block w-full whitespace-nowrap px-2 py-1 text-left text-micro leading-snug text-[color:var(--sf-text-2)] hover:bg-white/[0.05]'
                  }
                  onClick={() => {
                    window.electronAPI?.setSelectedModel?.(model.id);
                    onClose();
                  }}
                >
                  {model.label}
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
