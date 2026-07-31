import { theme } from './src/design/sideflow.tokens.js';

/**
 * Every design-system value reaches components as an ordinary utility.
 *
 * `theme` is spread in verbatim from src/design/sideflow.tokens.js — this file
 * deliberately declares no values of its own, so there is exactly one place to
 * change a token. Writing `text-[color:var(--sf-text-2)]` is no longer needed:
 * the token is `text-text-secondary`, the card radius is `rounded-card`, the
 * list-row height is `h-row`.
 *
 * Names that read oddly but are correct:
 *   border-border / border-border-strong   the group is `border`, so
 *                                          `colors.border.DEFAULT` → `border-border`
 *   text-text-primary                      the group is `text`, matching the token
 *   h-row (30px) vs p-row (6px)            `height.row` overrides the spacing
 *                                          scale for h-*; p-* still reads spacing
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      ...theme,

      // Not tokens — screen-level animation helpers still referenced by the
      // overlay's glass/liquid layers. They belong to the language v2 replaces
      // and should go when those screens migrate; removing them now would
      // change how existing screens render, which this pass does not touch.
      animation: {
        'fluid-mesh': 'fluid 28s ease infinite',
        'drift-slow': 'drift 34s ease-in-out infinite',
        'drift-slower': 'drift 44s ease-in-out infinite',
        'drift-reverse': 'driftReverse 40s ease-in-out infinite',
        'glass-sheen': 'glassSheen 18s ease-in-out infinite',
        // Status dot, busy: opacity 1 → 0.32 → 1 over 1.5s (spec §status).
        'dot-pulse': 'sf-dot-pulse 1.5s ease-in-out infinite',
      },
      keyframes: {
        fluid: {
          '0%, 100%': { 'background-position': '0% 50%' },
          '50%': { 'background-position': '100% 50%' },
        },
        drift: {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(8px, -10px, 0) scale(1.04)' },
        },
        driftReverse: {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(-9px, 8px, 0) scale(1.035)' },
        },
        glassSheen: {
          '0%, 100%': { opacity: '0.4' },
          '50%': { opacity: '0.62' },
        },
        'sf-dot-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.32' },
        },
      },
    },
  },
  plugins: [],
};
