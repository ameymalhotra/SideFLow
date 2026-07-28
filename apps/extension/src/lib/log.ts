/**
 * Log gating.
 *
 * The extension runs inside the user's ChatGPT/Claude/Gemini tabs. Unconditional
 * console output there is noise in someone else's devtools, and the scrapers in
 * particular log on every observation tick.
 *
 * Errors always print — if something is broken the user may need to paste it
 * into an issue. Warnings and debug output require a dev build or the
 * `debugLogging` option.
 */

let debugEnabled = false;

/** Enabled from the options page; read once at startup and on change. */
export function setDebugLogging(enabled: boolean): void {
  debugEnabled = enabled;
}

export function isDebugLogging(): boolean {
  return debugEnabled;
}

const isDev = (): boolean => {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
};

const shouldLog = () => isDev() || debugEnabled;

export const log = {
  debug(...args: unknown[]): void {
    if (shouldLog()) console.debug('[SideFlow]', ...args);
  },
  warn(...args: unknown[]): void {
    if (shouldLog()) console.warn('[SideFlow]', ...args);
  },
  /** Always printed: the user may need to report it. */
  error(...args: unknown[]): void {
    console.error('[SideFlow]', ...args);
  },
};
