import { ChevronDown } from 'lucide-react';
import type { SelectHTMLAttributes } from 'react';
import { forwardRef } from 'react';
import { cn } from './cn';

type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/**
 * A select wearing the Input treatment — same 32px height, r7, hairline, and
 * border-swap focus. The component matrix has no select of its own, so it
 * borrows `components.input` rather than inventing a fourth field style: a
 * select and a text field sitting in the same settings row have to line up.
 *
 * `appearance-none` plus an overlaid chevron, because the platform arrow cannot
 * be tinted and reads as a foreign object on a warm neutral surface.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, disabled, ...props },
  ref,
) {
  return (
    <div className="relative w-full">
      <select
        ref={ref}
        disabled={disabled}
        className={cn(
          'h-md w-full appearance-none rounded-field border pl-[10px] pr-[28px] text-body',
          'outline-none transition-colors duration-tint ease-linear',
          'bg-surface-1 border-border text-text-primary',
          'hover:bg-surface-2 hover:border-border-strong',
          'focus:bg-surface-2 focus:border-accent',
          'disabled:pointer-events-none disabled:bg-[color:var(--sf-input-bg-disabled)]',
          'disabled:border-border-subtle disabled:text-text-faint',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={12}
        strokeWidth={2.25}
        aria-hidden
        className="pointer-events-none absolute right-[10px] top-1/2 -translate-y-1/2 text-text-muted"
      />
    </div>
  );
});
