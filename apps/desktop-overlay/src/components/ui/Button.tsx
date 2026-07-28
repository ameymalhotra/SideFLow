import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { motion } from 'framer-motion';
import type { HTMLMotionProps } from 'framer-motion';
import { easeOut, TAP_SCALE } from '../../lib/motion';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md';

interface ButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'ref'>,
    Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'disabled'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold ' +
  'outline-none transition-colors duration-sf-fast ease-sf-out ' +
  'focus-visible:ring-2 focus-visible:ring-sf-accent-ring ' +
  'disabled:pointer-events-none disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  // The ONE canonical single-hue accent gradient — not the manager's blue→purple.
  primary:
    'text-white bg-sf-accent-gradient border border-white/15 shadow-sf-soft hover:brightness-110',
  secondary:
    'text-sf-text bg-sf-surface-soft border border-sf-border-soft hover:bg-sf-surface-strong',
  ghost: 'text-sf-text-2 bg-transparent hover:bg-sf-surface-soft hover:text-sf-text',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'text-meta px-3 py-1.5',
  md: 'text-body px-4 py-2',
};

/**
 * Shared button primitive. Three variants (primary/secondary/ghost) sourced from
 * the registered design tokens; press state uses the shared motion TAP_SCALE +
 * easeOut so every button depresses identically.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', type = 'button', className, disabled, ...props },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: TAP_SCALE }}
      transition={easeOut}
      className={cn(BASE, VARIANTS[variant], SIZES[size], className)}
      {...props}
    />
  );
});
