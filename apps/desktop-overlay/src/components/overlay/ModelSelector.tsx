import { AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { StatusDot } from '../ui';
import { MenuRow, MenuSurface } from './OverlayMenu';

interface ModelSelectorProps {
  models: ConnectedModel[];
  selectedId: string | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  /** The footer turns the model name red when the last turn failed. */
  failed?: boolean;
}

/** Footer model picker. Open state is controlled by the panel. */
export function ModelSelector({
  models,
  selectedId,
  open,
  onToggle,
  onClose,
  failed = false,
}: ModelSelectorProps) {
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
    <div ref={ref} className="relative min-w-0 shrink" data-no-window-drag>
      <button
        type="button"
        disabled={models.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`flex max-w-full items-center gap-row rounded-dot px-hair outline-none transition-colors duration-tint ease-linear hover:text-text-primary focus-visible:text-text-primary disabled:pointer-events-none disabled:text-text-disabled ${
          failed ? 'text-danger-hover' : 'text-text-secondary'
        }`}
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
        <span className="min-w-0 truncate font-mono text-mono-sm">{selectedLabel}</span>
        <ChevronDown
          size={10}
          strokeWidth={2.25}
          className={`shrink-0 text-text-muted transition-transform duration-tint ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {open && models.length > 0 ? (
          <MenuSurface
            id={listId}
            label="Model"
            className="bottom-full left-0 mb-hug max-h-[min(200px,40vh)] w-[280px] max-w-[calc(100vw-24px)] origin-bottom"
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
            {models.map((model, i) => {
              const active = model.id === selectedId;
              return (
                <MenuRow
                  key={model.id}
                  selected={active}
                  divided={i < models.length - 1}
                  onClick={() => {
                    window.electronAPI?.setSelectedModel?.(model.id);
                    onClose();
                  }}
                >
                  <span
                    className={`min-w-0 flex-1 truncate font-mono text-mono-sm ${active ? 'text-text-primary' : 'text-text-secondary'}`}
                  >
                    {model.label}
                  </span>
                  <StatusDot tone="ok" />
                </MenuRow>
              );
            })}
          </MenuSurface>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
