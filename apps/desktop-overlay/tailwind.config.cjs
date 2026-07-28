/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontSize: {
        // Tight type scale tuned for the 380px overlay panel. Two weights only (400/600).
        nano: ['9px', { lineHeight: '1.3' }],
        micro: ['10px', { lineHeight: '1.3' }],
        meta: ['11px', { lineHeight: '1.35' }],
        body: ['12.5px', { lineHeight: '1.5' }],
        title: ['13px', { lineHeight: '1.2', letterSpacing: '0.18em' }],
      },
      // ---------------------------------------------------------------------
      // Design tokens — thin Tailwind bindings over the CSS custom properties
      // defined in src/styles/global.css (:33-95). These do NOT introduce new
      // values or override anything; they only expose the existing --sf-* vars
      // as first-class utilities (e.g. text-sf-text-2, bg-sf-surface-soft,
      // rounded-sf-bubble) so consumers stop writing text-[color:var(--…)].
      // global.css remains the single source of truth for the values.
      // ---------------------------------------------------------------------
      colors: {
        'sf-bg': 'var(--sf-bg)',
        'sf-text': {
          DEFAULT: 'var(--sf-text)',
          2: 'var(--sf-text-2)',
        },
        'sf-muted': 'var(--sf-muted)',
        'sf-positive': 'var(--sf-positive)',
        'sf-warning': 'var(--sf-warning)',
        'sf-danger': 'var(--sf-danger)',
        'sf-line': 'var(--sf-line)',
        'sf-surface': {
          1: 'var(--sf-surface-1)',
          2: 'var(--sf-surface-2)',
          soft: 'var(--sf-surface-soft)',
          strong: 'var(--sf-surface-strong)',
          pop: 'var(--sf-surface-pop)',
        },
        'sf-border': {
          soft: 'var(--sf-border-soft)',
          medium: 'var(--sf-border-medium)',
        },
        'sf-accent': {
          DEFAULT: 'var(--sf-accent)',
          soft: 'var(--sf-accent-soft)',
          ring: 'var(--sf-accent-ring)',
        },
      },
      backgroundImage: {
        // The ONE canonical accent gradient (single-hue). Manager's divergent
        // blue→purple is intentionally not registered.
        'sf-accent-gradient': 'var(--sf-accent-gradient)',
      },
      borderRadius: {
        'sf-panel': 'var(--sf-radius-panel)',
        'sf-bubble': 'var(--sf-radius-bubble)',
        'sf-input': 'var(--sf-radius-input)',
        'sf-control': 'var(--sf-radius-control)',
      },
      boxShadow: {
        'sf-panel': 'var(--sf-shadow-panel)',
        'sf-soft': 'var(--sf-shadow-soft)',
      },
      blur: {
        'sf-panel': 'var(--sf-blur-panel)',
        'sf-soft': 'var(--sf-blur-soft)',
      },
      backdropBlur: {
        'sf-panel': 'var(--sf-blur-panel)',
        'sf-soft': 'var(--sf-blur-soft)',
      },
      transitionTimingFunction: {
        'sf-out': 'var(--sf-ease-out)',
        'sf-in-out': 'var(--sf-ease-in-out)',
      },
      transitionDuration: {
        'sf-fast': 'var(--sf-dur-fast)',
        'sf-base': 'var(--sf-dur-base)',
        'sf-slow': 'var(--sf-dur-slow)',
        'sf-morph': 'var(--sf-dur-morph)',
      },
      animation: {
        'fluid-mesh': 'fluid 28s ease infinite',
        'drift-slow': 'drift 34s ease-in-out infinite',
        'drift-slower': 'drift 44s ease-in-out infinite',
        'drift-reverse': 'driftReverse 40s ease-in-out infinite',
        'glass-sheen': 'glassSheen 18s ease-in-out infinite',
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
      },
    },
  },
  plugins: [],
};
