import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { useMotion } from '../../lib/motion';
import { cn } from '../ui';

/**
 * The one menu surface the overlay's three dropdowns share — context picker,
 * thread switcher, model selector. The reference gives all of them the same
 * shape: a card with a 24px caps header and 28px rows, a checkmark column for
 * the current item, and hairline dividers between rows.
 *
 * They previously each inlined their own radius, padding, row height and hover
 * fill, which is how three menus in one 380px panel ended up looking like three
 * different products.
 */

interface MenuSurfaceProps {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export function MenuSurface({ id, label, className, children, onKeyDown }: MenuSurfaceProps) {
  const { popoverVariants } = useMotion();

  return (
    <motion.div
      id={id}
      role="listbox"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      variants={popoverVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={cn(
        'absolute z-40 overflow-hidden rounded-card border border-border-strong bg-surface-2',
        'scrollbar-hide overflow-y-auto',
        className,
      )}
    >
      <div className="sticky top-0 z-10 flex h-xs items-center border-b border-border bg-surface-2 px-[10px]">
        <span className="font-mono text-mono-sm uppercase tracking-[0.06em] text-text-muted">
          {label}
        </span>
      </div>
      {children}
    </motion.div>
  );
}

interface MenuRowProps {
  selected: boolean;
  disabled?: boolean;
  divided?: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Rendered outside the row's button, e.g. a delete action. */
  trailing?: ReactNode;
}

/**
 * A 28px row. Selection is the checkmark plus a surface-3 fill — this is the one
 * place the system uses a fill for "current", because a menu row is a choice
 * being pointed at rather than an item selected in a list.
 */
export function MenuRow({
  selected,
  disabled = false,
  divided = true,
  onClick,
  children,
  trailing,
}: MenuRowProps) {
  return (
    <div
      className={cn(
        'group flex min-h-sm items-center gap-pair px-[10px]',
        'transition-colors duration-tint ease-linear',
        divided && 'border-b border-border-subtle',
        selected && 'bg-surface-3',
        !selected && !disabled && 'hover:bg-surface-3',
      )}
    >
      <span aria-hidden className="w-[10px] shrink-0 font-mono text-mono-sm text-accent">
        {selected ? '✓' : ''}
      </span>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        disabled={disabled}
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-pair py-[5px] text-left outline-none disabled:pointer-events-none"
      >
        {children}
      </button>
      {trailing}
    </div>
  );
}
