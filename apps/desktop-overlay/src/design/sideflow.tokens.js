// SideFlow — Tailwind theme + Framer Motion springs (v2 warm pass)
// Values only. Pair with src/styles/global.css, where the same values live as
// custom properties. That file is the source of truth for anything CSS reads;
// this one is the source of truth for anything JS reads.
//
// Three consumers, one file — do not fork it:
//   tailwind.config.mjs   `theme`      → every token becomes a utility
//   src/lib/motion.ts     `spring`/`tint`
//   src/components/ui/*   `components` → the per-state value matrix
//
// Plain .js on purpose: tailwind.config.mjs is loaded by Node, which cannot
// import TypeScript. tsconfig.app.json sets allowJs so the renderer can import
// it too. Types are inferred; motion.ts narrows what Framer Motion needs.

/* ------------------------------------------------------------------ */
/* tailwind.config.js — theme.extend                                   */
/* ------------------------------------------------------------------ */
export const theme = {
  colors: {
    surface: { 0: '#0C0B0A', 1: '#131211', 2: '#191715', 3: '#201E1B' },
    border: { subtle: '#221F1D', DEFAULT: '#2A2724', strong: '#363230', strongest: '#423D39' },
    text: {
      primary: '#F6F3EE',
      secondary: '#A7A19A',
      muted: '#746E67',
      disabled: '#4F4A46',
      faint: '#403C39',
      serif: '#C9C3BB',
    },
    accent: {
      DEFAULT: '#C08552',
      hover: '#CE9663',
      active: '#A26B3D',
      fg: '#17110A',
      quiet: '#2B2520',
      quietFg: '#7C6B58',
      border: '#4A3A28',
    },
    danger: {
      DEFAULT: '#BB6153',
      hover: '#C97264',
      fg: '#170D0B',
      bg: '#1F1817',
      bgHover: '#291D1C',
      border: '#40292A',
      borderHover: '#553534',
      quietBg: '#191514',
      quietFg: '#6B4C47',
      quietBorder: '#2A2222',
    },
    success: '#6E9070',
    warning: '#B08E45',
  },

  fontFamily: {
    sans: [
      '-apple-system',
      'BlinkMacSystemFont',
      'SF Pro Text',
      'Helvetica Neue',
      'Helvetica',
      'sans-serif',
    ],
    // "Newsreader Variable" is the family @fontsource-variable registers; plain
    // "Newsreader" stays for a system-installed copy. Matches --sf-font-serif.
    serif: ['Newsreader Variable', 'Newsreader', 'Iowan Old Style', 'Georgia', 'serif'],
    mono: ['ui-monospace', 'SF Mono', 'Menlo', 'monospace'],
  },

  // [size, { lineHeight, letterSpacing, fontWeight }]
  fontSize: {
    display: ['40px', { lineHeight: '44px', letterSpacing: '-0.020em', fontWeight: '400' }], // serif
    quote: ['15px', { lineHeight: '22px', letterSpacing: '0em', fontWeight: '400' }], // serif italic
    title: ['22px', { lineHeight: '28px', letterSpacing: '-0.022em', fontWeight: '620' }],
    heading: ['16px', { lineHeight: '22px', letterSpacing: '-0.016em', fontWeight: '590' }],
    strong: ['13px', { lineHeight: '20px', letterSpacing: '-0.012em', fontWeight: '590' }],
    body: ['13px', { lineHeight: '20px', letterSpacing: '-0.008em', fontWeight: '400' }],
    label: ['12px', { lineHeight: '16px', letterSpacing: '0em', fontWeight: '500' }],
    caps: ['11px', { lineHeight: '14px', letterSpacing: '0.080em', fontWeight: '590' }],
    mono: ['12px', { lineHeight: '18px', letterSpacing: '0em', fontWeight: '400' }],
    'mono-sm': ['11px', { lineHeight: '16px', letterSpacing: '0em', fontWeight: '400' }],
  },

  // 8pt base, named by intent. block/section are the deliberate off-grid steps.
  spacing: {
    hair: '2px',
    hug: '4px',
    pair: '8px',
    group: '12px',
    block: '20px',
    section: '56px',
    row: '6px',
    card: '14px',
    panel: '16px',
  },

  height: {
    xs: '24px',
    sm: '28px',
    md: '32px',
    lg: '40px',
    row: '30px', // off-grid: 32 stacked reads as a spreadsheet
    titlebar: '44px',
    orb: '72px',
  },

  // A square icon button is one control measured on both axes, so the control
  // scale is mirrored here. Without this `w-md` silently resolves to nothing
  // and the button stretches to its container.
  width: {
    xs: '24px',
    sm: '28px',
    md: '32px',
    lg: '40px',
    orb: '72px',
  },

  // odd steps so outer = inner + padding always resolves
  borderRadius: {
    dot: '3px',
    control: '5px',
    field: '7px',
    card: '9px',
    window: '10px',
    panel: '13px',
    full: '9999px',
  },

  boxShadow: { none: 'none' }, // SideFlow has no shadows — hairlines only

  backgroundImage: {
    grain:
      "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>\")",
  },
  // grain layer: fixed inset-0, bg-grain, bg-[length:160px_160px], opacity-[0.035]

  transitionTimingFunction: {
    // CSS fallbacks only — springs sampled to linear(). Prefer Framer Motion.
    press: 'linear(0, .4 12%, .86 28%, 1.02 46%, 1)',
    snap: 'linear(0, .36 12%, .78 26%, 1.03 42%, 1.01 62%, 1)',
    settle: 'linear(0, .32 10%, .79 24%, 1.04 40%, .99 58%, 1)',
  },
  transitionDuration: { tint: '120ms', tintSlow: '140ms' },
};

/* ------------------------------------------------------------------ */
/* Framer Motion — springs. Never a duration for geometry.             */
/* ------------------------------------------------------------------ */
export const spring = {
  // button press: scale 1 → 0.985 → 1
  press: { type: 'spring', stiffness: 520, damping: 30, mass: 1 },
  // popovers, thread switcher, selection bar sliding between rows
  snap: { type: 'spring', stiffness: 420, damping: 32, mass: 1 },
  // orb → panel expand / collapse; slight mass so the panel has weight
  settle: { type: 'spring', stiffness: 260, damping: 26, mass: 1.1 },
  // orb snapping to a screen edge after a drag
  drag: { type: 'spring', stiffness: 700, damping: 40, mass: 1 },
};

// Colour never springs — it flickers. Tint transitions stay linear.
export const tint = { duration: 0.12, ease: 'linear' };

export const motionRecipes = {
  button: {
    whileHover: {
      /* colour only — handle with CSS transition, not motion */
    },
    whileTap: { scale: 0.985, transition: spring.press },
  },
  panel: {
    initial: { opacity: 0, scale: 0.96, originX: 1, originY: 1 },
    animate: { opacity: 1, scale: 1, transition: spring.settle },
    exit: { opacity: 0, scale: 0.97, transition: { ...spring.snap, damping: 38 } },
  },
  popover: {
    initial: { opacity: 0, y: -4, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1, transition: spring.snap },
    exit: { opacity: 0, y: -2, transition: tint },
  },
  selectionBar: { layout: true, transition: spring.snap }, // layoutId on the 2px bar
  orbPulse: {
    animate: { opacity: [1, 0.32, 1] },
    transition: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
  },
};

/* ------------------------------------------------------------------ */
/* Component state matrix — bg / fg / border per state                 */
/* h28 buttons, r5. Padding: filled 0 11px, ghost 0 9px (optical).     */
/* ------------------------------------------------------------------ */
export const components = {
  button: {
    primary: {
      default: { bg: '#C08552', fg: '#17110A', border: 'none' },
      hover: { bg: '#CE9663', fg: '#17110A', border: 'none' },
      active: { bg: '#A26B3D', fg: '#17110A', border: 'none', scale: 0.985 },
      disabled: { bg: '#2B2520', fg: '#7C6B58', border: 'none' },
    },
    secondary: {
      default: { bg: '#201E1B', fg: '#F4F1EC', border: '#363230' },
      hover: { bg: '#2A2724', fg: '#F4F1EC', border: '#423D39' },
      active: { bg: '#161413', fg: '#F4F1EC', border: '#423D39', scale: 0.985 },
      disabled: { bg: '#191715', fg: '#57524D', border: '#232120' },
    },
    ghost: {
      default: { bg: 'transparent', fg: '#A7A19A', border: 'transparent' },
      hover: { bg: '#201E1B', fg: '#F4F1EC', border: 'transparent' },
      active: { bg: '#2A2724', fg: '#F4F1EC', border: 'transparent', scale: 0.985 },
      disabled: { bg: 'transparent', fg: '#4F4A46', border: 'transparent' },
    },
    destructive: {
      default: { bg: '#1F1817', fg: '#BB6153', border: '#40292A' },
      hover: { bg: '#291D1C', fg: '#C97264', border: '#553534' },
      active: { bg: '#BB6153', fg: '#170D0B', border: '#663D3B', scale: 0.985 },
      disabled: { bg: '#191514', fg: '#6B4C47', border: '#2A2222' },
    },
  },

  // h32, r7, padding 0 10px
  input: {
    default: { bg: '#131211', border: '#2A2724', fg: '#F6F3EE', placeholder: '#57524D' },
    hover: { bg: '#191715', border: '#363230', fg: '#F6F3EE' },
    focus: { bg: '#191715', border: '#C08552', fg: '#F6F3EE', caret: '#C08552' }, // border swap, no ring
    error: { bg: '#191514', border: '#BB6153', fg: '#F6F3EE', message: '#BB6153' },
    disabled: { bg: '#121110', border: '#221F1D', fg: '#403C39' },
  },

  // r9, padding 14px, 1px border
  card: {
    default: { bg: '#191715', border: '#2A2724' },
    hover: { bg: '#1C1A18', border: '#363230' },
    selected: {
      bg: '#191715',
      border: '#C08552',
      bar: { width: 2, color: '#C08552', inset: 'left-0 inset-y-0' },
    },
    disabled: { bg: '#121110', border: '#221F1D', fg: '#403C39' },
  },

  // h30 rows, divider #221F1D; selection is a bar, never a fill
  row: {
    default: { bg: 'transparent', fg: '#F6F3EE' },
    hover: { bg: '#201E1B', fg: '#F6F3EE' },
    selected: { bg: 'transparent', fg: '#F6F3EE', weight: 560, bar: '#C08552' },
    disabled: { bg: 'transparent', fg: '#4F4A46' },
  },

  // 6px circle (optical: reads equal to an 8px square)
  statusDot: {
    ok: '#6E9070',
    busy: '#C08552', // opacity pulse 1 → 0.32 → 1 over 1.5s
    warn: '#B08E45',
    error: '#BB6153',
    idle: '#746E67',
    off: '#403C39',
    disabled: '#363230',
  },

  // 34×20 track, 16px knob, 2px inset
  toggle: {
    on: { track: '#C08552', knob: '#F5F5F6', border: 'none' },
    off: { track: '#2A2724', knob: '#746E67', border: '#363230' },
  },
};
