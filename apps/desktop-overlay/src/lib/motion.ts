import type { TargetAndTransition, Transition, Variants } from 'framer-motion';
import { useReducedMotion } from 'framer-motion';
import { spring as springValues, tint as tintValues } from '../design/sideflow.tokens.js';

/**
 * The overlay's motion vocabulary. The numbers come from
 * src/design/sideflow.tokens.js; this file types them, fixes the direction
 * convention, and resolves the reduced-motion preference so no component has to.
 *
 * The variant shapes started from that file's `motionRecipes` and are restated
 * here rather than re-exported, because they need Framer's types (`Variants`,
 * `Easing`) that a plain-JS module cannot express.
 *
 * Two rules from the spec, and everything here follows from them:
 *
 * 1. GEOMETRY SPRINGS, COLOUR DOES NOT. Position, scale and size animate on a
 *    spring. Fills, borders and text colour animate on a 120ms linear tint —
 *    a spring overshoots, and an overshooting colour reads as a flicker.
 *    In practice colour is a CSS transition (`transition-colors duration-tint
 *    ease-linear`), not a Framer animation; `tint` exists for the cases where a
 *    colour genuinely has to be driven from JS.
 *
 * 2. ONE DIRECTION CONVENTION. The sign of `y` is decided by what the element
 *    is, never per-component:
 *      surfaces DROP  — a menu or popover belongs to the control above it, so
 *                       it starts above its resting place (negative y).
 *      content  RISES — a message or row is pushed into place by what came
 *                       before it, so it starts below (positive y).
 *    Exits mirror their entrance at half the distance, so a surface retreats
 *    the way it arrived instead of sliding through its anchor.
 */

/** Travel for content, which rises into place. See rule 2. */
const RISE = 6;
/** Travel for surfaces, which drop from their trigger. Negated at use. See rule 2. */
const DROP = 4;

/** Everything resolves to this under prefers-reduced-motion: state, no travel. */
const INSTANT: Transition = { duration: 0 };

/** The four springs, plus the linear tint that colour uses instead of a spring. */
interface SpringSet {
  press: Transition;
  snap: Transition;
  settle: Transition;
  drag: Transition;
}

/** Everything `useMotion()` hands a component. */
interface MotionSet {
  spring: SpringSet;
  tint: Transition;
  panelVariants: Variants;
  popoverVariants: Variants;
  messageVariants: Variants;
  selectionBar: { layout: boolean; transition: Transition };
  orbPulse: { animate: TargetAndTransition; transition: Transition };
  pressable: { scale: number; transition: Transition };
}

/**
 * The four springs, straight from the token file. The token module is plain JS,
 * so `type` widens to `string` on import; restating the literal is what narrows
 * these to Framer's `Transition` without restating the tuned numbers.
 */
export const spring: SpringSet = {
  /** 520/30/1 — button press, scale 1 → 0.985 → 1. */
  press: { ...springValues.press, type: 'spring' },
  /** 420/32/1 — popovers, thread switcher, the selection bar moving between rows. */
  snap: { ...springValues.snap, type: 'spring' },
  /** 260/26/1.1 — orb → panel expand and collapse; the extra mass gives it weight. */
  settle: { ...springValues.settle, type: 'spring' },
  /** 700/40/1 — the orb snapping to a screen edge after a drag. */
  drag: { ...springValues.drag, type: 'spring' },
};

/**
 * Colour only — 120ms linear. Never use this for geometry, and never use a
 * spring for colour. Prefer the CSS utilities (`duration-tint ease-linear`);
 * this is for colour driven from JS.
 */
export const tint: Transition = { ...tintValues, ease: 'linear' };

/* ------------------------------------------------------------------ */
/* Variants — the consolidated set. Nothing bespoke lives in a screen. */
/* ------------------------------------------------------------------ */

/** Orb → panel expand and collapse. Grows from the corner it is anchored to. */
export const panelVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, originX: 1, originY: 1 },
  animate: { opacity: 1, scale: 1, transition: spring.settle },
  exit: { opacity: 0, scale: 0.97, transition: { ...spring.snap, damping: 38 } },
};

/**
 * Every menu and popover in the overlay: ContextPicker, ModelSelector,
 * ThreadSwitcher. A surface, so it DROPS (negative y) — this is the single
 * convention replacing the differing y-signs those three screens once inlined.
 */
export const popoverVariants: Variants = {
  initial: { opacity: 0, y: -DROP, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: spring.snap },
  exit: { opacity: 0, y: -DROP / 2, scale: 0.98, transition: tint },
};

/**
 * A message entering the thread. Content, so it RISES (positive y), where the
 * copy previously local to MessageBubble scaled from 0.9 with no travel at all.
 */
export const messageVariants: Variants = {
  initial: { opacity: 0, y: RISE, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: spring.snap },
  exit: { opacity: 0, y: RISE / 2, scale: 0.98, transition: tint },
};

/**
 * The 2px accent selection bar sliding between rows. Spread onto the bar with a
 * shared `layoutId`; Framer interpolates the position, so there are no variants.
 */
export const selectionBar: MotionSet['selectionBar'] = { layout: true, transition: spring.snap };

/** Status dot, busy: opacity 1 → 0.32 → 1 over 1.5s. */
export const orbPulse: MotionSet['orbPulse'] = {
  animate: { opacity: [1, 0.32, 1] },
  transition: { duration: 1.5, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' },
};

/** Press feedback for any button. Geometry only — the fill change is CSS. */
export const pressable: MotionSet['pressable'] = { scale: 0.985, transition: spring.press };

/* ------------------------------------------------------------------ */
/* Reduced motion — decided once, here.                                */
/* ------------------------------------------------------------------ */

const FULL: MotionSet = {
  spring,
  tint,
  panelVariants,
  popoverVariants,
  messageVariants,
  selectionBar,
  orbPulse,
  pressable,
};

/**
 * Under reduced motion nothing travels, scales, or pulses: elements appear and
 * disappear at their resting geometry. Opacity is kept — a cross-fade is not
 * vestibular motion, and dropping it would make surfaces pop in harshly.
 */
const REDUCED: MotionSet = {
  spring: { press: INSTANT, snap: INSTANT, settle: INSTANT, drag: INSTANT },
  tint: INSTANT,
  panelVariants: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: INSTANT },
    exit: { opacity: 0, transition: INSTANT },
  },
  popoverVariants: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: INSTANT },
    exit: { opacity: 0, transition: INSTANT },
  },
  messageVariants: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: INSTANT },
    exit: { opacity: 0, transition: INSTANT },
  },
  selectionBar: { layout: false, transition: INSTANT },
  orbPulse: { animate: { opacity: 1 }, transition: INSTANT },
  pressable: { scale: 1, transition: INSTANT },
};

/**
 * The one place prefers-reduced-motion is handled. Components take their
 * transitions and variants from this hook rather than importing the constants,
 * so honouring the preference is not something a component can forget:
 *
 *   const { popoverVariants, pressable } = useMotion();
 *
 * Reactive — Framer's useReducedMotion subscribes to the media query, so
 * toggling the OS setting re-renders rather than needing a restart. The CSS side
 * of the same preference lives in the reduced-motion blocks of global.css.
 */
export function useMotion(): MotionSet {
  return useReducedMotion() ? REDUCED : FULL;
}

/* ------------------------------------------------------------------ */
/* DEPRECATED — the pre-v2 vocabulary. Delete with the screen migration. */
/* ------------------------------------------------------------------ */

/**
 * PanelContent, MessageBubble, ContextPicker, ModelSelector and ThreadSwitcher
 * still import these. This pass does not touch those screens, so the names stay
 * until it does — removing them now would only break the build.
 *
 * The values are frozen at what they were rather than re-pointed at the springs:
 * a silent behaviour change across five screens is not what this commit is for.
 * The matching `--sf-ease-` and `--sf-dur-` custom properties are already gone,
 * so these are the last copies.
 *
 * Nothing new should import from this block. Use `useMotion()`.
 *
 * @deprecated Superseded by `spring`, `tint` and `useMotion()`.
 */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** @deprecated Superseded by `spring`, `tint` and `useMotion()`. */
export const EASE_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/** @deprecated Superseded by `spring`, `tint` and `useMotion()`. */
export const DUR = { fast: 0.14, base: 0.22, slow: 0.32, morph: 0.38 } as const;

/** @deprecated Superseded by `spring`, `tint` and `useMotion()`. */
export const easeOut: Transition = { duration: DUR.fast, ease: EASE_OUT };

/** @deprecated Superseded by `spring`, `tint` and `useMotion()`. */
export const easeOutContent: Transition = { duration: DUR.base, ease: EASE_OUT };

/** @deprecated Superseded by `spring`, `tint` and `useMotion()`. */
export const easeInOut: Transition = { duration: DUR.base, ease: EASE_IN_OUT };

/** @deprecated Superseded by `pressable`, which presses to 0.985 on spring.press. */
export const TAP_SCALE = 0.96;

/** @deprecated Superseded by `popoverVariants` via `useMotion()`. */
export const dropdownVariants = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.98 },
} as const;
