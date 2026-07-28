import { setDebugLogging } from './log';
import { SITES, type Site } from './sites';

/**
 * Extension-local settings.
 *
 * Only what is genuinely browser-side lives here. Providers, models, the system
 * prompt, the shortcut and all data control belong to the desktop app; putting
 * any of them here too would create two sources of truth for one setting.
 */
export interface ExtensionOptions {
  /** Sites the content script is allowed to read. */
  enabledSites: Site[];
  /** Verbose console output in the page, off by default. */
  debugLogging: boolean;
}

export const DEFAULT_EXTENSION_OPTIONS: ExtensionOptions = {
  enabledSites: [...SITES],
  debugLogging: false,
};

const STORAGE_KEY = 'sideflow-options';

export async function loadOptions(): Promise<ExtensionOptions> {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const raw = stored?.[STORAGE_KEY] as Partial<ExtensionOptions> | undefined;
    return {
      // Filter against SITES so a stale stored value cannot enable a site that
      // no longer exists, or one that was never valid.
      enabledSites: Array.isArray(raw?.enabledSites)
        ? raw.enabledSites.filter((s): s is Site => (SITES as readonly string[]).includes(s))
        : DEFAULT_EXTENSION_OPTIONS.enabledSites,
      debugLogging:
        typeof raw?.debugLogging === 'boolean'
          ? raw.debugLogging
          : DEFAULT_EXTENSION_OPTIONS.debugLogging,
    };
  } catch {
    return { ...DEFAULT_EXTENSION_OPTIONS };
  }
}

export async function saveOptions(patch: Partial<ExtensionOptions>): Promise<ExtensionOptions> {
  const next = { ...(await loadOptions()), ...patch };
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  setDebugLogging(next.debugLogging);
  return next;
}

/** Apply stored options to this context, and keep them applied on change. */
export async function initOptions(): Promise<ExtensionOptions> {
  const options = await loadOptions();
  setDebugLogging(options.debugLogging);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE_KEY]) return;
    const updated = changes[STORAGE_KEY].newValue as Partial<ExtensionOptions> | undefined;
    if (typeof updated?.debugLogging === 'boolean') setDebugLogging(updated.debugLogging);
  });

  return options;
}
