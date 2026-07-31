import type { InputHTMLAttributes } from 'react';
import { forwardRef, useId } from 'react';
import { cn } from './cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /**
   * The error state from the matrix. Pass the message itself to render it
   * beneath the field; pass `true` for the field styling with no message.
   */
  error?: string | boolean;
}

/**
 * `components.input` from src/design/sideflow.tokens.js, state for state.
 * 32px tall, r7, 0 10px padding.
 *
 * Focus is a border swap to accent and nothing else — no ring, no glow, no
 * shadow. The caret takes the accent too, which is the only other thing
 * marking the field as live.
 *
 * Error outranks focus: a field that is both focused and rejected keeps the
 * danger border, because the reason it is red is the more useful signal.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, error, disabled, id, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-error`;
  const hasError = Boolean(error);

  return (
    <div className="flex flex-col gap-hug">
      <input
        ref={ref}
        id={inputId}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={typeof error === 'string' ? messageId : undefined}
        className={cn(
          'h-md w-full rounded-field border px-[10px] text-body',
          'outline-none transition-colors duration-tint ease-linear',
          'bg-surface-1 border-border text-text-primary',
          'caret-accent placeholder:text-[color:var(--sf-input-placeholder)]',
          'hover:bg-surface-2 hover:border-border-strong',
          'focus:bg-surface-2 focus:border-accent',
          hasError && 'bg-danger-quietBg border-danger hover:border-danger focus:border-danger',
          'disabled:pointer-events-none disabled:bg-[color:var(--sf-input-bg-disabled)]',
          'disabled:border-border-subtle disabled:text-text-faint',
          className,
        )}
        {...props}
      />
      {typeof error === 'string' && error.length > 0 && (
        <span id={messageId} className="text-label text-danger">
          {error}
        </span>
      )}
    </div>
  );
});
