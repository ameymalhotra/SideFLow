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

      // Not tokens — the two indeterminate loops the design system does define.
      // Nothing else lives here: the glass/liquid drift keyframes belonged to
      // the language v2 replaced, and v2 has no gradients to drift, no shadows
      // to sheen, and hairlines instead of both.
      animation: {
        // Status dot, busy: opacity 1 → 0.32 → 1 over 1.5s (spec §status).
        'dot-pulse': 'sf-dot-pulse 1.5s ease-in-out infinite',
        // Indeterminate progress for the thinking card — the model reports no
        // progress, so the bar travels rather than fills.
        sweep: 'sf-sweep 1.4s linear infinite',
      },
      keyframes: {
        'sf-dot-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.32' },
        },
        'sf-sweep': {
          '0%': { left: '-33%' },
          '100%': { left: '100%' },
        },
      },
    },
  },
  plugins: [],
};
