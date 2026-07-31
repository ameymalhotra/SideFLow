import { motion } from 'framer-motion';
import { useMotion } from '../../lib/motion';
import { cn } from './cn';

/** The tones in `components.statusDot`. */
export type StatusTone = 'ok' | 'busy' | 'warn' | 'error' | 'idle' | 'off' | 'disabled';

/**
 * Pre-v2 tone names, still passed by PanelContent.
 * @deprecated Use the matrix tones above.
 */
export type LegacyStatusTone = 'accent' | 'positive' | 'warning' | 'danger' | 'muted';

/** @deprecated The spec has one dot size, 6px. Accepted so PanelContent compiles. */
export type StatusSize = 'sm' | 'md';

interface StatusDotProps {
  tone?: StatusTone | LegacyStatusTone;
  /** @deprecated Ignored — the spec has one size. */
  size?: StatusSize;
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

/** Old names → matrix tones, so the pre-v2 call sites keep working. */
const LEGACY_TONES: Record<LegacyStatusTone, StatusTone> = {
  accent: 'busy',
  positive: 'ok',
  warning: 'warn',
  danger: 'error',
  muted: 'idle',
};

function resolveTone(tone: StatusTone | LegacyStatusTone): StatusTone {
  return tone in LEGACY_TONES ? LEGACY_TONES[tone as LegacyStatusTone] : (tone as StatusTone);
}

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
export function StatusDot({ tone = 'idle', pulse, className }: StatusDotProps) {
  const resolved = resolveTone(tone);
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
