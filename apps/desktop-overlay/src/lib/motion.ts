import type { Transition } from 'framer-motion';

/**
 * Single source of truth for motion across the overlay. CSS mirrors these values
 * via the --sf-ease-* / --sf-dur-* tokens in global.css, so Framer Motion and CSS
 * transitions decelerate identically and the whole UI feels like one object.
 */

/** Standard deceleration curve — matches --sf-ease-out. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Duration scale in seconds (Framer uses seconds; CSS tokens mirror these in ms). */
export const DUR = {
  fast: 0.14,
  base: 0.22,
  slow: 0.32,
} as const;

/** Snappy spring for glyph / menu micro-interactions. */
export const spring: Transition = { type: 'spring', stiffness: 520, damping: 34 };

/** Default decelerating transition for small enter/exit moves. */
export const easeOut: Transition = { duration: DUR.fast, ease: EASE_OUT };

/** Slightly slower variant for content (messages) so text settles rather than snaps. */
export const easeOutContent: Transition = { duration: DUR.base, ease: EASE_OUT };
