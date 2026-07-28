import type { InputHTMLAttributes } from 'react';
import { forwardRef } from 'react';
import { cn } from './cn';

type InputProps = InputHTMLAttributes<HTMLInputElement>;

/**
 * Shared text input primitive. Uses the registered surface/border/radius tokens
 * (rounded-sf-input) and the accent ring on focus. Replaces the ad-hoc
 * `w-full rounded-2xl border border-white/12 bg-white/[0.06] …` strings the
 * manager re-inlines on every field.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-sf-input border border-sf-border-soft bg-sf-surface-soft',
        'px-3 py-2.5 text-body text-sf-text placeholder:text-sf-muted',
        'outline-none transition-colors duration-sf-fast ease-sf-out',
        'focus:border-sf-border-medium focus:ring-2 focus:ring-sf-accent-ring',
        'disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
});
