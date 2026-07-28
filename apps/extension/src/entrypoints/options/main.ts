import type { BridgeStatus } from '../../lib/bridge-status';
import { DEFAULT_EXTENSION_OPTIONS, loadOptions, saveOptions } from '../../lib/options';
import { SITES } from '../../lib/sites';

/**
 * Deliberately small.
 *
 * The desktop app owns providers, models, the system prompt, the shortcut and
 * all data control. Duplicating any of that here would create two sources of
 * truth for one setting, so this page covers only what is genuinely
 * browser-side: which sites to read, debug logging, and diagnostics.
 */
const openDesktopButton = document.getElementById('open-desktop');
const debugToggle = document.getElementById('debug-logging') as HTMLInputElement | null;
const diagnosticsList = document.getElementById('diagnostics');
const copyButton = document.getElementById('copy-diagnostics');

const siteToggles = SITES.map((site) => ({
  site,
  input: document.querySelector<HTMLInputElement>(`input[data-site="${site}"]`),
}));

async function hydrate(): Promise<void> {
  const options = await loadOptions();
  if (debugToggle) debugToggle.checked = options.debugLogging;
  for (const { site, input } of siteToggles) {
    if (input) input.checked = options.enabledSites.includes(site);
  }
}

for (const { site, input } of siteToggles) {
  input?.addEventListener('change', async () => {
    const current = await loadOptions();
    const enabled = new Set(current.enabledSites);
    if (input.checked) enabled.add(site);
    else enabled.delete(site);
    await saveOptions({ enabledSites: [...enabled] });
  });
}

debugToggle?.addEventListener('change', async () => {
  await saveOptions({ debugLogging: debugToggle.checked });
});

openDesktopButton?.addEventListener('click', () => {
  chrome.tabs.create({ url: 'sideflow://manager' });
});

function renderDiagnostics(status: BridgeStatus | null): void {
  if (!diagnosticsList) return;
  const manifest = chrome.runtime.getManifest();
  const rows: Array<[string, string]> = [
    ['Version', manifest.version],
    ['Extension ID', chrome.runtime.id],
    ['Native host', 'com.sideflow.nmh'],
    ['Status', status?.code ?? 'unknown'],
    ['Desktop', status?.connected ? 'connected' : 'not connected'],
    ['Native port', status?.nativeMessaging ? 'open' : 'closed'],
    ['Last relay', status?.lastRelayAt ? new Date(status.lastRelayAt).toLocaleString() : 'never'],
    ['Last error', status?.detail ?? 'none'],
  ];

  diagnosticsList.replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

let latest: BridgeStatus | null = null;

chrome.runtime.sendMessage({ type: 'get_status' }, (response?: BridgeStatus) => {
  if (chrome.runtime.lastError || !response) {
    renderDiagnostics(null);
    return;
  }
  latest = response;
  renderDiagnostics(response);
});

copyButton?.addEventListener('click', async () => {
  const text = [...(diagnosticsList?.children ?? [])]
    .map((el) => el.textContent ?? '')
    .reduce<string[]>((lines, value, i) => {
      if (i % 2 === 0) lines.push(value);
      else lines[lines.length - 1] = `${lines[lines.length - 1]}: ${value}`;
      return lines;
    }, [])
    .join('\n');

  try {
    await navigator.clipboard.writeText(`${text}\nuser agent: ${navigator.userAgent}`);
    if (copyButton) copyButton.textContent = 'Copied';
    setTimeout(() => {
      if (copyButton) copyButton.textContent = 'Copy diagnostics';
    }, 1500);
  } catch {
    // Clipboard denied; the values are on screen to copy by hand.
  }
});

void hydrate().catch(() => {
  if (debugToggle) debugToggle.checked = DEFAULT_EXTENSION_OPTIONS.debugLogging;
});

void latest;
