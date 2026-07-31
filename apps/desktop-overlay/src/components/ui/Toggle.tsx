import { motion } from 'framer-motion';
import { useMotion } from '../../lib/motion';
import { cn } from './cn';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Required — the control renders no text of its own. */
  'aria-label': string;
  className?: string;
}

/**
 * `components.toggle` from src/design/sideflow.tokens.js. A 34×20 track, a 16px
 * knob, 2px inset.
 *
 * Off carries a hairline and on does not: the accent fill is its own edge, and
 * a border on top of it would read as a seam.
 *
 * The knob travels on spring.snap — geometry, so it springs. The track colour
 * crosses on the 120ms linear tint, because colour never springs. Both come
 * from useMotion(), so reduced motion moves the knob instantly.
 *
 * Focus is a border swap to accent, consistent with every other control. On
 * needs a ring-width border it does not otherwise have, so it gets a
 * transparent one to keep the track exactly 34×20 in both states.
 */
export function Toggle({
  checked,
  onChange,
  disabled = false,
  className,
  'aria-label': ariaLabel,
}: ToggleProps) {
  const { spring } = useMotion();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex h-[20px] w-[34px] shrink-0 items-center rounded-full border p-[2px]',
        'outline-none transition-colors duration-tint ease-linear',
        'focus-visible:border-accent',
        'disabled:pointer-events-none disabled:opacity-60',
        checked ? 'justify-end bg-accent border-transparent' : 'bg-border border-border-strong',
        className,
      )}
    >
      <motion.span
        layout
        transition={spring.snap}
        className={cn(
          'block h-[16px] w-[16px] rounded-full',
          checked ? 'bg-[color:var(--sf-toggle-on-knob)]' : 'bg-text-muted',
        )}
      />
    </button>
  );
}
