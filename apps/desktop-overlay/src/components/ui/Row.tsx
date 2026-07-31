import type { HTMLAttributes } from 'react';
import { cn } from './cn';

interface RowProps extends HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  disabled?: boolean;
  /** Hairline divider beneath. Drop it on the last row of a list. */
  divided?: boolean;
}

/**
 * `components.row` from src/design/sideflow.tokens.js. A dense list row.
 *
 * 30px tall, not 32 — the spec's call, and the reason is that five 32px rows
 * stacked stop reading as a list and start reading as a spreadsheet.
 *
 * Selection is a 2px accent bar at the left edge and a slightly heavier label.
 * It is never a fill: hover already owns the fill, so a selected row under the
 * cursor would otherwise have no way to show both at once.
 */
export function Row({
  selected = false,
  disabled = false,
  divided = true,
  className,
  children,
  ...props
}: RowProps) {
  return (
    <div
      aria-disabled={disabled || undefined}
      // Not aria-selected: that needs a role (option/row/tab) that a generic
      // container has no business asserting. Consumers that put this in a
      // listbox or grid pass the role and the matching ARIA state themselves.
      data-selected={selected || undefined}
      className={cn(
        'relative flex h-row items-center gap-pair px-group text-label',
        'transition-colors duration-tint ease-linear',
        divided && 'border-b border-border-subtle',
        disabled ? 'text-text-disabled' : 'text-text-primary',
        !disabled && 'hover:bg-surface-3',
        // 560 sits between the 500 a row label carries and the 590 of a card
        // title: enough to mark the row without it jumping a weight step.
        selected && !disabled && 'font-[560]',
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
