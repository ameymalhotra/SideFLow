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

// accent + muted come from design tokens. positive/warning/danger have no
// semantic token yet (global.css defines only the single accent), so they fall
// back to the Tailwind palette here — see the follow-up note to add
// --sf-positive / --sf-warning / --sf-danger tokens and repoint these.
const TONES: Record<StatusTone, string> = {
  accent: 'bg-sf-accent',
  positive: 'bg-emerald-400',
  warning: 'bg-amber-400',
  danger: 'bg-rose-400',
  muted: 'bg-sf-muted',
};

const SIZES: Record<StatusSize, string> = {
  sm: 'h-1.5 w-1.5',
  md: 'h-2.5 w-2.5',
};

/**
 * Shared status indicator dot. Consolidates the five differently-sized raw dots
 * the audit found across ManagerApp / ChatPanel / Onboarding / OllamaModelPicker
 * / MainAppSidebar into one tone+size primitive.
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
