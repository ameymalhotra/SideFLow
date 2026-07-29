import {
  BRIDGE_STATUS_COPY,
  type BridgeStatus,
  isStaleWorkerResponse,
} from '../../lib/bridge-status';

const card = document.getElementById('status-card');
const statusText = document.getElementById('status-text');
const statusSub = document.getElementById('status-sub');
const launchAppButton = document.getElementById('launch-app');
const retryButton = document.getElementById('retry') as HTMLButtonElement | null;
const diagnosticsButton = document.getElementById('copy-diagnostics');

const APP_MANAGER_URL = 'sideflow://manager';

let latest: BridgeStatus | null = null;

function render(status: BridgeStatus): void {
  // A response with no code came from a background worker built before the
  // status taxonomy existed, i.e. Chrome is running a stale copy.
  if (isStaleWorkerResponse(status)) {
    status = { ...status, code: 'stale_worker' };
  }
  latest = status;
  const copy = BRIDGE_STATUS_COPY[status.code] ?? BRIDGE_STATUS_COPY.ws_unreachable;

  card?.classList.remove('loading');
  card?.classList.toggle('connected', status.connected);
  card?.classList.toggle('disconnected', !status.connected);

  if (statusText) statusText.textContent = copy.title;
  if (statusSub) statusSub.textContent = copy.body;

  // Only offer the action that can actually help in this state.
  if (retryButton) {
    const canRetry = copy.action === 'retry' || copy.action === 'reload_extension';
    retryButton.hidden = !canRetry;
    retryButton.textContent = copy.action === 'reload_extension' ? 'Try again' : 'Retry now';
  }
  if (launchAppButton) {
    launchAppButton.textContent = status.connected ? 'Open SideFlow' : 'Open SideFlow Desktop';
  }
}

/**
 * A long-lived port, not a one-shot request.
 *
 * The popup used to ask for status exactly once at load and never update, so if
 * the desktop app connected while the popup was open it kept insisting the
 * bridge was unavailable until you closed and reopened it — the primary status
 * surface actively lying. The port also keeps the MV3 service worker alive for
 * as long as the popup is open, which is exactly the window that matters.
 */
function subscribe(): void {
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: 'sideflow-popup' });
  } catch {
    // Service worker unreachable; the one-shot fallback below still paints.
    return;
  }

  port.onMessage.addListener((msg: { type?: string; status?: BridgeStatus }) => {
    if (msg?.type === 'status' && msg.status) render(msg.status);
  });

  retryButton?.addEventListener('click', () => {
    if (statusSub) statusSub.textContent = 'Reconnecting…';
    port.postMessage({ type: 'reconnect_now' });
  });
}

// Cold-start fallback: if the service worker was asleep the port may take a
// moment, so paint something immediately.
chrome.runtime.sendMessage({ type: 'get_status' }, (response?: BridgeStatus) => {
  if (chrome.runtime.lastError || !response) return;
  if (!latest) render(response);
});

subscribe();

launchAppButton?.addEventListener('click', () => {
  chrome.tabs.create({ url: APP_MANAGER_URL }, () => {
    const err = chrome.runtime.lastError;
    if (err?.message && statusSub) {
      // Happens when the desktop app has never been installed, so nothing is
      // registered to handle the sideflow:// scheme.
      statusSub.textContent = 'Could not open SideFlow Desktop. Is it installed and running?';
    }
  });
});

/**
 * Everything a maintainer needs to triage a bridge problem, and nothing from
 * the user's conversations. Turns a support thread into a paste.
 */
diagnosticsButton?.addEventListener('click', async () => {
  const manifest = chrome.runtime.getManifest();
  const diagnostics = [
    `SideFlow extension ${manifest.version}`,
    `extension id: ${chrome.runtime.id}`,
    'native host:  com.sideflow.nmh',
    `status:       ${latest?.code ?? 'unknown'}`,
    `desktop:      ${latest?.connected ? 'connected' : 'not connected'}`,
    `native port:  ${latest?.nativeMessaging ? 'open' : 'closed'}`,
    `last relay:   ${latest?.lastRelayAt ? new Date(latest.lastRelayAt).toISOString() : 'never'}`,
    `last error:   ${latest?.detail ?? 'none'}`,
    `user agent:   ${navigator.userAgent}`,
  ].join('\n');

  try {
    await navigator.clipboard.writeText(diagnostics);
    if (diagnosticsButton) diagnosticsButton.textContent = 'Copied';
    setTimeout(() => {
      if (diagnosticsButton) diagnosticsButton.textContent = 'Copy diagnostics';
    }, 1500);
  } catch {
    if (statusSub) statusSub.textContent = 'Could not copy to the clipboard.';
  }
});
