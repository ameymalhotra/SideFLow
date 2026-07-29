/**
 * Convert a keyboard event into an Electron accelerator.
 *
 * The important detail is that this reads `event.code` — the physical key —
 * rather than `event.key`, which is the *character produced*. On macOS holding
 * Option produces a dead key (Option+K is `˚`, Option+S is `ß`), and holding
 * Shift produces punctuation (Shift+1 is `!`). Feeding either to
 * `globalShortcut.register` fails, so the shortcut silently never registers and
 * the UI shows a character nobody typed.
 */

/** Physical keys that are modifiers, not the shortcut's key. */
const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'MetaLeft',
  'MetaRight',
  'AltLeft',
  'AltRight',
  'ShiftLeft',
  'ShiftRight',
  'CapsLock',
]);

/** `event.code` -> Electron accelerator token, where they differ. */
const CODE_ALIASES: Record<string, string> = {
  Space: 'Space',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Return',
  NumpadEnter: 'Return',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

export interface AcceleratorSource {
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * @returns an Electron accelerator, or null when the combination is unusable.
 *
 * Rejects modifier-only presses, and anything without a modifier: a global
 * shortcut with no modifier would swallow that key for every application on the
 * system.
 */
export function acceleratorFromEvent(event: AcceleratorSource): string | null {
  if (MODIFIER_CODES.has(event.code)) return null;

  const modifiers: string[] = [];
  if (event.metaKey || event.ctrlKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  if (modifiers.length === 0) return null;

  const key = keyTokenFromCode(event.code);
  if (!key) return null;

  return [...modifiers, key].join('+');
}

/** `event.code` -> the token Electron expects, or null if unsupported. */
function keyTokenFromCode(code: string): string | null {
  if (CODE_ALIASES[code]) return CODE_ALIASES[code];
  // KeyA -> A
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  // Digit1 -> 1
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  // Numpad3 -> 3
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  // F1..F24
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return null;
}
