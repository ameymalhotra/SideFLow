import type { HTMLAttributes } from 'react';
import { cn } from './cn';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Light the hover state. For cards that are actually clickable. */
  interactive?: boolean;
  /** Selection is the 2px accent bar plus an accent border — never a fill. */
  selected?: boolean;
  disabled?: boolean;
  /** Drop the 14px interior when the caller controls its own spacing. */
  padded?: boolean;
}

/**
 * `components.card` from src/design/sideflow.tokens.js. r9, 14px interior, 1px
 * hairline, no shadow — SideFlow has none anywhere.
 *
 * 14px is an optical decision from the spec, not a rounding error: at 16 the
 * 12/13px type inside floated, and at 12 the title crowded the hairline.
 *
 * Selected is an accent border plus a 2px accent bar down the left edge, inset
 * to full height. The fill does not change — a selected card and a default card
 * are the same colour, which is what keeps a list of them readable.
 */
export function Card({
  interactive = false,
  selected = false,
  disabled = false,
  padded = true,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      aria-disabled={disabled || undefined}
      // Not aria-selected: that needs a role (option/row/tab) that a generic
      // container has no business asserting. Consumers that put this in a
      // listbox or grid pass the role and the matching ARIA state themselves.
      data-selected={selected || undefined}
      className={cn(
        'relative overflow-hidden rounded-card border',
        'transition-colors duration-tint ease-linear',
        padded && 'p-card',
        disabled
          ? 'bg-[color:var(--sf-card-bg-disabled)] border-border-subtle text-text-faint'
          : 'bg-surface-2 border-border',
        interactive &&
          !disabled &&
          !selected &&
          'hover:bg-[color:var(--sf-card-bg-hover)] hover:border-border-strong',
        selected && !disabled && 'border-accent',
        className,
      )}
      {...props}
    >
      {selected && !disabled && (
        <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
      )}
      {children}
    </div>
  );
}
