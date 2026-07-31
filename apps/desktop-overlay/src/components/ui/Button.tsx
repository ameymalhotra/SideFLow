import type { HTMLMotionProps } from 'framer-motion';
import { motion } from 'framer-motion';
import type { ButtonHTMLAttributes } from 'react';
import { forwardRef } from 'react';
import { useMotion } from '../../lib/motion';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md';

interface ButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'ref'>,
    Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'disabled'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/**
 * Every state below is the `components.button` matrix in
 * src/design/sideflow.tokens.js. Where a matrix value is also a theme token it
 * is written as the utility (bg-accent-hover); the handful that are
 * component-scoped and were never tokens are read from the custom properties in
 * global.css (var(--sf-btn-secondary-fg)). Nothing here is invented.
 *
 * Optical decisions from the spec, deliberately not normalised:
 *   · filled variants pad 0 11px, not 12 — a border reads wider than a fill, so
 *     a filled and a bordered button only look equal at 11 vs 12
 *   · ghost pads 0 9px so its LABEL aligns with its neighbours' labels rather
 *     than their boxes
 *
 * Every variant carries a 1px border, transparent where the matrix says
 * `border: 'none'`. That gives all four one box model and lets focus be a
 * border swap with no layout shift — the reference does the same for ghost.
 *
 * Focus is a border swap to accent. No outer ring, no glow, no shadow. Primary
 * is the one case the matrix does not cover: accent-on-accent has no contrast,
 * so it swaps to accent-fg, which is already primary's own label colour.
 *
 * Colour never springs — fills move on the 120ms linear tint
 * (`transition-colors duration-tint ease-linear`). Only the press scale is a
 * spring, and it comes from useMotion(), so reduced motion is already handled.
 */
const BASE = cn(
  'inline-flex select-none items-center justify-center gap-pair',
  'rounded-control border',
  'outline-none transition-colors duration-tint ease-linear',
  'disabled:pointer-events-none',
);

const VARIANTS: Record<ButtonVariant, string> = {
  primary: cn(
    'px-[11px] text-label font-[590] border-transparent',
    'bg-accent text-accent-fg',
    'hover:bg-accent-hover',
    'active:bg-accent-active',
    'focus-visible:border-accent-fg',
    'disabled:bg-accent-quiet disabled:text-accent-quietFg',
  ),
  secondary: cn(
    'px-[11px] text-label font-[560]',
    'bg-surface-3 text-[color:var(--sf-btn-secondary-fg)] border-border-strong',
    'hover:bg-border hover:border-border-strongest',
    'active:bg-[color:var(--sf-btn-secondary-bg-active)] active:border-border-strongest',
    'focus-visible:border-accent',
    'disabled:bg-surface-2 disabled:text-[color:var(--sf-btn-secondary-fg-disabled)]',
    'disabled:border-[color:var(--sf-btn-secondary-border-disabled)]',
  ),
  ghost: cn(
    'px-[9px] text-label font-[500]',
    'bg-transparent text-text-secondary border-transparent',
    'hover:bg-surface-3 hover:text-[color:var(--sf-btn-ghost-fg-hover)]',
    'active:bg-border active:text-[color:var(--sf-btn-ghost-fg-active)]',
    'focus-visible:border-accent',
    'disabled:bg-transparent disabled:text-text-disabled',
  ),
  destructive: cn(
    'px-[11px] text-label font-[560]',
    'bg-danger-bg text-danger border-danger-border',
    'hover:bg-danger-bgHover hover:text-danger-hover hover:border-danger-borderHover',
    'active:bg-danger active:text-danger-fg active:border-[color:var(--sf-btn-danger-border-active)]',
    'focus-visible:border-accent',
    'disabled:bg-danger-quietBg disabled:text-danger-quietFg disabled:border-danger-quietBorder',
  ),
};

/**
 * 28px is the spec's default button height. `md` is the 32px control height,
 * for a button that has to line up with an Input or a Select rather than
 * another button — a settings row with a field and a button beside it.
 */
const SIZES: Record<ButtonSize, string> = {
  sm: 'h-sm',
  md: 'h-md',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'sm', type = 'button', className, disabled, ...props },
  ref,
) {
  const { pressable } = useMotion();

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : pressable}
      className={cn(BASE, VARIANTS[variant], SIZES[size], className)}
      {...props}
    />
  );
});
