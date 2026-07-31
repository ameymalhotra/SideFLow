import { motion } from 'framer-motion';
import { useMotion } from '../../lib/motion';
import { cn } from './cn';

/** The tones in `components.statusDot`. */
export type StatusTone = 'ok' | 'busy' | 'warn' | 'error' | 'idle' | 'off' | 'disabled';

interface StatusDotProps {
  tone?: StatusTone;
  /** Busy pulses on its own; this forces the pulse for any tone. */
  pulse?: boolean;
  className?: string;
}

const TONES: Record<StatusTone, string> = {
  ok: 'bg-success',
  busy: 'bg-accent',
  warn: 'bg-warning',
  error: 'bg-danger',
  idle: 'bg-text-muted',
  off: 'bg-text-faint',
  disabled: 'bg-border-strong',
};

/**
 * `components.statusDot` from src/design/sideflow.tokens.js.
 *
 * 6px, not 8. A filled circle reads larger than a square of the same size, and
 * at 6 it carries the same weight as the 12px label beside it — which is the
 * whole job of a status dot.
 *
 * `busy` pulses 1 → 0.32 → 1 over 1.5s. The pulse comes from useMotion(), so
 * under reduced motion it holds at full opacity instead of breathing.
 */
export function StatusDot({ tone: resolved = 'idle', pulse, className }: StatusDotProps) {
  const { orbPulse } = useMotion();
  const shouldPulse = pulse ?? resolved === 'busy';

  return (
    <motion.span
      aria-hidden
      className={cn(
        'inline-block h-[6px] w-[6px] shrink-0 rounded-dot',
        TONES[resolved],
        className,
      )}
      animate={shouldPulse ? orbPulse.animate : undefined}
      transition={shouldPulse ? orbPulse.transition : undefined}
    />
  );
}
