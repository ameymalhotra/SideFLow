import { describe, expect, it } from 'vitest';
import { acceleratorFromEvent } from '../../src/lib/accelerator';
import { formatAccelerator } from '../../src/lib/format';

const press = (
  code: string,
  mods: Partial<Record<'meta' | 'ctrl' | 'alt' | 'shift', boolean>> = {},
) => ({
  code,
  metaKey: Boolean(mods.meta),
  ctrlKey: Boolean(mods.ctrl),
  altKey: Boolean(mods.alt),
  shiftKey: Boolean(mods.shift),
});

/**
 * The recorder reads event.code (the physical key), not event.key (the character
 * produced). On macOS, holding Option produces a dead key — Option+K is `˚` —
 * and holding Shift produces punctuation — Shift+1 is `!`. Building an
 * accelerator from those yields something globalShortcut.register rejects, so
 * the shortcut silently never registers while the UI displays a character the
 * user never typed.
 */
describe('acceleratorFromEvent', () => {
  it('builds a plain modifier + letter accelerator', () => {
    expect(acceleratorFromEvent(press('KeyK', { meta: true }))).toBe('CommandOrControl+K');
  });

  it('orders modifiers consistently regardless of press order', () => {
    expect(acceleratorFromEvent(press('KeyJ', { shift: true, alt: true, meta: true }))).toBe(
      'CommandOrControl+Alt+Shift+J',
    );
  });

  // The bug this module exists for.
  it('resolves Option+K to K, not the dead key it produces on macOS', () => {
    const result = acceleratorFromEvent(press('KeyK', { meta: true, alt: true }));
    expect(result).toBe('CommandOrControl+Alt+K');
    expect(result).not.toContain('˚');
  });

  it('resolves Shift+1 to 1, not the punctuation it produces', () => {
    const result = acceleratorFromEvent(press('Digit1', { meta: true, shift: true }));
    expect(result).toBe('CommandOrControl+Shift+1');
    expect(result).not.toContain('!');
  });

  it.each([
    ['Space', 'CommandOrControl+Shift+Space'],
    ['Escape', 'CommandOrControl+Shift+Esc'],
    ['ArrowUp', 'CommandOrControl+Shift+Up'],
    ['Enter', 'CommandOrControl+Shift+Return'],
    ['Period', 'CommandOrControl+Shift+.'],
    ['F5', 'CommandOrControl+Shift+F5'],
  ])('maps the physical key %s to a token Electron accepts', (code, expected) => {
    expect(acceleratorFromEvent(press(code, { meta: true, shift: true }))).toBe(expected);
  });

  describe('rejects', () => {
    it.each(['ControlLeft', 'MetaLeft', 'AltRight', 'ShiftLeft', 'CapsLock'])(
      'a modifier-only press (%s)',
      (code) => {
        expect(acceleratorFromEvent(press(code, { meta: true }))).toBeNull();
      },
    );

    // A global shortcut with no modifier swallows that key for every
    // application on the system.
    it('a bare key with no modifier', () => {
      expect(acceleratorFromEvent(press('KeyK'))).toBeNull();
      expect(acceleratorFromEvent(press('Space'))).toBeNull();
    });

    it('a key with no Electron token rather than inventing one', () => {
      expect(acceleratorFromEvent(press('Lang1', { meta: true }))).toBeNull();
      expect(acceleratorFromEvent(press('BrowserBack', { meta: true }))).toBeNull();
    });
  });

  it('treats Ctrl and Cmd identically, since CommandOrControl covers both', () => {
    expect(acceleratorFromEvent(press('KeyK', { ctrl: true }))).toBe(
      acceleratorFromEvent(press('KeyK', { meta: true })),
    );
  });
});

/** What the recorder produces must survive the round trip to the display. */
describe('recorded accelerators render back', () => {
  it.each([
    press('KeyK', { meta: true, alt: true }),
    press('Digit1', { meta: true, shift: true }),
    press('Space', { meta: true, shift: true }),
    press('F5', { ctrl: true }),
  ])('formats without falling back to the empty placeholder', (event) => {
    const accelerator = acceleratorFromEvent(event);
    expect(accelerator).toBeTruthy();
    const label = formatAccelerator(accelerator);
    expect(label).not.toBe('—');
    expect(label.length).toBeGreaterThan(0);
    // No raw Electron token should leak into the label.
    expect(label).not.toContain('CommandOrControl');
  });
});
