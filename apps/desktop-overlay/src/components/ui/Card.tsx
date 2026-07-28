import type { HTMLAttributes } from 'react';
import { cn } from './cn';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Drop the default padding when the caller controls its own spacing. */
  padded?: boolean;
}

/**
 * Shared surface container. Uses the graphite glass surface + soft border/shadow
 * tokens. Radius is rounded-sf-input (20px) — the closest existing token to the
 * manager's ad-hoc rounded-2xl cards; if a dedicated --sf-radius-card is added
 * later, only this line changes.
 */
export function Card({ padded = true, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-sf-input border border-sf-border-soft bg-sf-surface-1 shadow-sf-soft',
        padded && 'p-4',
        className,
      )}
      {...props}
    />
  );
}
