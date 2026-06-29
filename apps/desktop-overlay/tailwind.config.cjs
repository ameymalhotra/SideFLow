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
