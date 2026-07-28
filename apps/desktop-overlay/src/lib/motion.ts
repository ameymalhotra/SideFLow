import type { Transition } from 'framer-motion';

/**
 * Single source of truth for motion across the overlay. CSS mirrors these values
 * via the --sf-ease-* / --sf-dur-* tokens in global.css, so Framer Motion and CSS
 * transitions decelerate identically and the whole UI feels like one object.
 */

/** Standard deceleration curve — matches --sf-ease-out. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Symmetric in-out curve — matches --sf-ease-in-out. */
export const EASE_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/** Duration scale in seconds (Framer uses seconds; CSS tokens mirror these in ms). */
export const DUR = {
  fast: 0.14,
  base: 0.22,
  slow: 0.32,
  morph: 0.38,
} as const;

/** Snappy spring for glyph / menu micro-interactions. */
export const spring: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
};

/** Default decelerating transition for small enter/exit moves. */
export const easeOut: Transition = { duration: DUR.fast, ease: EASE_OUT };

/** Slightly slower variant for content (messages) so text settles rather than snaps. */
export const easeOutContent: Transition = {
  duration: DUR.base,
  ease: EASE_OUT,
};

/** Symmetric transition for morph/collapse moves — matches --sf-ease-in-out. */
export const easeInOut: Transition = { duration: DUR.base, ease: EASE_IN_OUT };

/** Press-down scale for tappable controls (buttons). Pair with the `easeOut` transition. */
export const TAP_SCALE = 0.96;

/**
 * Shared dropdown/menu enter-exit variants. Standardizes the fade+scale+lift the
 * overlay's three menus (ContextPicker / ModelSelector / ThreadSwitcher) each
 * inline today with differing y-signs. Not yet wired into those screens.
 */
export const dropdownVariants = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.98 },
} as const;
