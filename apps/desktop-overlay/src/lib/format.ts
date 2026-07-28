const IS_MAC =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

/** Electron accelerator token -> what the platform actually shows the user. */
const MAC_SYMBOLS: Record<string, string> = {
  commandorcontrol: '⌘',
  cmdorctrl: '⌘',
  command: '⌘',
  cmd: '⌘',
  control: '⌃',
  ctrl: '⌃',
  alt: '⌥',
  option: '⌥',
  shift: '⇧',
  super: '⌘',
  space: 'Space',
};

const OTHER_NAMES: Record<string, string> = {
  commandorcontrol: 'Ctrl',
  cmdorctrl: 'Ctrl',
  command: 'Win',
  cmd: 'Win',
  control: 'Ctrl',
  ctrl: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  super: 'Win',
  space: 'Space',
};

/**
 * Render an Electron accelerator the way the current platform writes it, so the
 * UI stops hardcoding a shortcut string that may not be the one registered.
 *
 * `formatAccelerator('CommandOrControl+Shift+Space')`
 *   -> '⌘⇧Space' on macOS, 'Ctrl+Shift+Space' elsewhere.
 */
export function formatAccelerator(accelerator: string | null | undefined): string {
  if (!accelerator) return '—';
  const parts = accelerator.split('+').filter(Boolean);
  const table = IS_MAC ? MAC_SYMBOLS : OTHER_NAMES;
  const rendered = parts.map((part) => {
    const key = part.trim().toLowerCase();
    if (table[key]) return table[key];
    return part.length === 1 ? part.toUpperCase() : part;
  });
  // macOS writes modifiers as adjacent symbols; everyone else joins with '+'.
  return IS_MAC ? rendered.join('') : rendered.join('+');
}

export function formatTimestamp(ts: number | null) {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
