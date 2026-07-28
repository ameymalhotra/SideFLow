import { cn } from './cn';

export type StatusTone = 'accent' | 'positive' | 'warning' | 'danger' | 'muted';
export type StatusSize = 'sm' | 'md';

interface StatusDotProps {
  tone?: StatusTone;
  size?: StatusSize;
  /** Soft blink for "live/connected" states. */
  pulse?: boolean;
  className?: string;
}

// Every tone is a registered design token.
const TONES: Record<StatusTone, string> = {
  accent: 'bg-sf-accent',
  positive: 'bg-sf-positive',
  warning: 'bg-sf-warning',
  danger: 'bg-sf-danger',
  muted: 'bg-sf-muted',
};

const SIZES: Record<StatusSize, string> = {
  sm: 'h-1.5 w-1.5',
  md: 'h-2.5 w-2.5',
};

/**
 * Shared status indicator dot, replacing the differently-sized raw dots that had
 * accumulated across the overlay and manager screens.
 */
export function StatusDot({
  tone = 'muted',
  size = 'md',
  pulse = false,
  className,
}: StatusDotProps) {
  return (
    <span
      className={cn(
        'inline-block shrink-0 rounded-full',
        SIZES[size],
        TONES[tone],
        pulse && 'animate-pulse',
        className,
      )}
    />
  );
}
