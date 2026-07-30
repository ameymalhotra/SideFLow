const {
  Notification,
  app,
  BrowserWindow,
  globalShortcut,
  dialog,
  ipcMain,
  safeStorage,
  screen,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const {
  OVERLAY_PANEL_SIZE,
  ORB_SIZE,
  MANAGER_SIZE,
  BROADCAST_DEBOUNCE_MS,
  DEFAULT_SHORTCUT,
} = require('./constants');
const { createDesktopStateStore, getOrCreateBridgeToken } = require('./desktop-state');
const { registerNativeMessagingHosts } = require('./register-native-messaging');
const { startExtensionBridge } = require('./extension-bridge');
const { runAssistantTurn } = require('./assistant');
const { streamInference } = require('./llm-inference');
const { HumanMessage } = require('@langchain/core/messages');
const { installAppMenu } = require('./app-menu');
const { createTray, rebuildTrayMenu, destroyTray } = require('./tray');

const APP_PROTOCOL = 'sideflow';

/*
 * Separate the development data directory from the installed app's.
 *
 * Electron derives userData from package.json's `name`, and electron-builder's
 * productName only reaches Info.plist — so a packaged build and a dev run
 * otherwise share one directory. That means the installed app silently inherits
 * whatever dev left behind (skipping onboarding entirely), a "clear all data" in
 * dev wipes real data, and the two fight over the native-messaging launcher.
 *
 * Must run before anything reads the path — createDesktopStateStore() below does.
 */
const IS_DEV = !app.isPackaged && process.env.NODE_ENV === 'development';
if (IS_DEV) {
  app.setPath('userData', `${app.getPath('userData')}-dev`);
}

/** How long to wait for the renderer's collapse ack before forcing the resize. */
const COLLAPSE_WATCHDOG_MS = 600;
let overlayWindow;
let managerWindow;
let overlayMode = 'collapsed';
let broadcastDesktopTimer = null;
let orbPosition = null;
let wsServer = null;
const desktopStore = createDesktopStateStore();
let pendingProtocolUrl = null;
/** AbortController for the in-flight assistant turn, so the overlay can cancel a stream. */
let activeAssistantAbort = null;
/**
 * True once the user has actually asked to quit. Closing a window is not a
 * quit: the app lives in the tray, and the overlay's close is intercepted.
 */
let isQuitting = false;
/** Fallback resize if the renderer never acknowledges a collapse. See requestCollapse. */
let collapseWatchdog = null;

/**
 * Non-persisted state describing how the app is actually running right now:
 * whether the global shortcut took, whether the OS keychain is usable, whether
 * the native-messaging manifests were written.
 *
 * This exists because every one of those used to fail with nothing but a
 * console.warn, leaving the UI showing a cheerful default while the feature was
 * dead. It is merged into the payload the renderer receives.
 */
const runtimeStatus = {
  shortcut: { accelerator: null, registered: false, error: null },
  secureStorage: { available: true, backend: null },
  nativeMessaging: { ok: false, written: [], errors: [] },
};

function getShowFloatingOrb() {
  return desktopStore.getState().preferences?.showFloatingOrb !== false;
}

const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1';

/** modelId of the Ollama model we've pinned in memory, or null when none is warm. */
let warmedOllamaModelId = null;

/** Native Ollama host root, derived from the provider's base-URL override (minus `/v1`). */
function getOllamaRoot() {
  const provider = desktopStore.getState().providers.find((p) => p.id === 'ollama');
  const base = (provider?.apiBaseUrl || '').trim() || DEFAULT_OLLAMA_BASE_URL;
  return base.replace(/\/+$/, '').replace(/\/v1$/, '');
}

/**
 * Ask Ollama to load (`keep_alive: -1`, pin until we unload) or unload
 * (`keep_alive: 0`) a model, with no generation. Fire-and-forget and never
 * throws — failures (Ollama not running) are logged, not surfaced. The warm
 * call can take a while for large models, so it gets a generous timeout.
 */
async function setOllamaKeepAlive(modelId, keepAlive) {
  if (typeof modelId !== 'string' || !modelId) return;
  const root = getOllamaRoot();
  try {
    await fetch(`${root}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelId, keep_alive: keepAlive }),
      signal: AbortSignal.timeout(keepAlive === 0 ? 5000 : 180000),
    });
  } catch (err) {
    console.error('[SideFlow] Ollama keep-alive request failed:', err?.message ?? err);
  }
}

/**
 * Reconcile the warm Ollama model with the current selection: unload the
 * previously-pinned model when the user switches away (to another Ollama model
 * or a non-Ollama provider), and pin the newly-selected one. Idempotent — safe
 * to call after any selection/model mutation.
 */
function syncOllamaRuntime() {
  const state = desktopStore.getState();
  const selected = state.connectedModels.find((m) => m.id === state.selectedModelId) ?? null;
  const nextModelId = selected?.providerId === 'ollama' ? (selected.modelId ?? selected.id) : null;
  if (warmedOllamaModelId && warmedOllamaModelId !== nextModelId) {
    void setOllamaKeepAlive(warmedOllamaModelId, 0);
    warmedOllamaModelId = null;
  }
  if (nextModelId && nextModelId !== warmedOllamaModelId) {
    warmedOllamaModelId = nextModelId;
    void setOllamaKeepAlive(nextModelId, -1);
  }
}

/**
 * One entry from Ollama's `/api/tags`. Every field is optional because this is
 * untrusted JSON off the wire — the mapping below re-validates each one.
 *
 * @typedef {{
 *   model?: unknown,
 *   name?: unknown,
 *   size?: unknown,
 *   details?: { parameter_size?: unknown, family?: unknown },
 * }} OllamaTag
 */

/**
 * Discover models installed in a locally running Ollama instance via its native
 * `/api/tags` endpoint. Honors a per-provider base-URL override (so a custom
 * host/port works) by stripping the OpenAI-compat `/v1` suffix to reach the root.
 * Returns `{ ok, models, error }` — never throws — so the renderer can surface a
 * friendly message when Ollama isn't running.
 */
async function listOllamaModels() {
  const root = getOllamaRoot();
  try {
    const res = await fetch(`${root}/api/tags`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        error: `Ollama responded with ${res.status}`,
      };
    }
    const data = /** @type {{ models?: OllamaTag[] }} */ (await res.json());
    const models = (Array.isArray(data?.models) ? data.models : [])
      .map((m) => {
        // Ollama has used both `model` and `name` as the identifier across
        // versions. Resolve each to a string up front rather than leaving a
        // non-string to fall through to the sort, which would throw.
        const id = typeof m?.model === 'string' ? m.model : '';
        const name = typeof m?.name === 'string' ? m.name : '';
        return {
          modelId: id || name,
          label: name || id,
          paramSize: typeof m?.details?.parameter_size === 'string' ? m.details.parameter_size : '',
          family: typeof m?.details?.family === 'string' ? m.details.family : '',
          size: typeof m?.size === 'number' && Number.isFinite(m.size) ? m.size : 0,
        };
      })
      .filter((m) => m.modelId !== '')
      .sort((a, b) => a.label.localeCompare(b.label));
    return { ok: true, models, error: null };
  } catch (err) {
    const message =
      err?.name === 'TimeoutError'
        ? `Couldn't reach Ollama at ${root}. Is it running?`
        : err instanceof Error
          ? err.message
          : 'Failed to query Ollama';
    return { ok: false, models: [], error: message };
  }
}

/** Collapsed: show small orb or hide window. Expanded: always show. */
function applyFloatingOrbVisibility() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (overlayMode === 'expanded') {
    overlayWindow.show();
    return;
  }
  if (getShowFloatingOrb()) {
    setCollapsedBounds();
    overlayWindow.show();
  } else {
    overlayWindow.hide();
  }
}

function parseProtocolTarget(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== `${APP_PROTOCOL}:`) return null;
    const host = parsed.hostname || '';
    const pathName = parsed.pathname.replace(/^\/+/, '');
    const target = (host || pathName || 'manager').toLowerCase();
    return target === 'orb' ? 'orb' : 'manager';
  } catch {
    return null;
  }
}

function handleProtocolUrl(rawUrl) {
  const target = parseProtocolTarget(rawUrl);
  if (!target) return false;
  // Only defer while the app is still starting. Both targets recreate their
  // window on demand now, so a closed window is no longer a reason to stash the
  // URL — which previously left sideflow://manager permanently dead, because
  // the stash was drained exactly once at startup.
  if (!app.isReady()) {
    pendingProtocolUrl = rawUrl;
    return true;
  }
  if (target === 'orb') {
    focusOrb();
  } else {
    showManagerWindow();
  }
  return true;
}

function getStatePath() {
  return path.join(app.getPath('userData'), 'overlay-state.json');
}

function readSavedState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(getStatePath(), 'utf8'));
    if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      orbPosition = { x: Math.round(parsed.x), y: Math.round(parsed.y) };
    }
  } catch (err) {
    console.error('[SideFlow] readSavedState failed:', err);
  }
}

function saveState() {
  if (!orbPosition) return;
  try {
    fs.writeFileSync(getStatePath(), JSON.stringify(orbPosition), 'utf8');
  } catch (err) {
    console.error('[SideFlow] saveState failed:', err);
  }
}

function getCombinedWorkArea() {
  const displays = screen.getAllDisplays();
  if (displays.length === 0) return screen.getPrimaryDisplay().workArea;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const display of displays) {
    const bounds = display.workArea;
    minX = Math.min(minX, bounds.x);
    minY = Math.min(minY, bounds.y);
    maxX = Math.max(maxX, bounds.x + bounds.width);
    maxY = Math.max(maxY, bounds.y + bounds.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function clampToAllDisplays(x, y, width, height) {
  const bounds = getCombinedWorkArea();
  return {
    x: Math.min(Math.max(Math.round(x), bounds.x), bounds.x + bounds.width - width),
    y: Math.min(Math.max(Math.round(y), bounds.y), bounds.y + bounds.height - height),
  };
}

function getDefaultOrbPosition() {
  const bounds = screen.getPrimaryDisplay().workArea;
  return {
    x: bounds.x + bounds.width - ORB_SIZE.width - 24,
    y: bounds.y + bounds.height - ORB_SIZE.height - 24,
  };
}

function getCurrentOrbPosition() {
  const fallback = orbPosition ?? getDefaultOrbPosition();
  return clampToAllDisplays(fallback.x, fallback.y, ORB_SIZE.width, ORB_SIZE.height);
}

function setCollapsedBounds() {
  if (!overlayWindow) return;
  const next = getCurrentOrbPosition();
  overlayWindow.setBounds(
    { x: next.x, y: next.y, width: ORB_SIZE.width, height: ORB_SIZE.height },
    false,
  );
}

function setExpandedBounds() {
  if (!overlayWindow) return;
  const orb = getCurrentOrbPosition();
  const orbCenterX = orb.x + ORB_SIZE.width / 2;
  const orbCenterY = orb.y + ORB_SIZE.height / 2;
  const target = clampToAllDisplays(
    orbCenterX - OVERLAY_PANEL_SIZE.width / 2,
    orbCenterY - OVERLAY_PANEL_SIZE.height / 2,
    OVERLAY_PANEL_SIZE.width,
    OVERLAY_PANEL_SIZE.height,
  );
  overlayWindow.setBounds(
    {
      x: target.x,
      y: target.y,
      width: OVERLAY_PANEL_SIZE.width,
      height: OVERLAY_PANEL_SIZE.height,
    },
    false,
  );
}

function getExpansionInfo() {
  const orb = getCurrentOrbPosition();
  const orbCenterX = orb.x + ORB_SIZE.width / 2;
  const orbCenterY = orb.y + ORB_SIZE.height / 2;
  const target = clampToAllDisplays(
    orbCenterX - OVERLAY_PANEL_SIZE.width / 2,
    orbCenterY - OVERLAY_PANEL_SIZE.height / 2,
    OVERLAY_PANEL_SIZE.width,
    OVERLAY_PANEL_SIZE.height,
  );
  const orbLeft = orbCenterX - target.x;
  const orbTop = orbCenterY - target.y;
  return {
    orbLeft,
    orbTop,
    originX: (orbLeft / OVERLAY_PANEL_SIZE.width) * 100,
    originY: (orbTop / OVERLAY_PANEL_SIZE.height) * 100,
  };
}

function loadRenderer(windowRef, view) {
  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    windowRef.loadURL(`http://localhost:5173/?view=${view}`);
  } else {
    windowRef.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
      query: { view },
    });
  }
}

function sendToWindow(windowRef, channel, payload) {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.webContents.send(channel, payload);
}

function getActiveContextLabel() {
  const state = desktopStore.getState();
  const activeConversation =
    state.conversations.find((item) => item.id === state.activeConversationId) ??
    state.conversations[0] ??
    null;
  if (!activeConversation) return 'Waiting for extension context';
  return `${activeConversation.site.toUpperCase()} • ${activeConversation.lastMessagePreview}`;
}

function getActiveConversation() {
  const state = desktopStore.getState();
  return (
    state.conversations.find((item) => item.id === state.activeConversationId) ??
    state.conversations[0] ??
    null
  );
}

/** True when a synced browser chat exists with at least one captured message (same bar as LLM context). */
function isChatContextAvailable() {
  const conv = getActiveConversation();
  return Boolean(conv && Array.isArray(conv.messages) && conv.messages.length > 0);
}

function getOverlayContextPayload() {
  const state = desktopStore.getState();
  const conversation = getActiveConversation();
  return {
    label: getActiveContextLabel(),
    chatAvailable: isChatContextAvailable(),
    activeConversationId: state.activeConversationId,
    // Surfaced so the overlay can warn when the capture is suspect, instead of
    // letting a partial transcript quietly produce a wrong-looking answer.
    scrapeQuality: conversation?.scrapeQuality ?? 'primary',
  };
}

function broadcastDesktopState() {
  const state = { ...desktopStore.getPublicState(), runtime: runtimeStatus };
  sendToWindow(managerWindow, 'desktop-state', state);
  sendToWindow(overlayWindow, 'desktop-state', state);
  rebuildTrayMenu(trayHandlers);
  const modelsState = {
    models: state.connectedModels.map((model) => ({
      id: model.id,
      label: model.label,
    })),
    selectedId: state.selectedModelId,
  };
  sendToWindow(overlayWindow, 'models-state', modelsState);
  sendToWindow(managerWindow, 'models-state', modelsState);
  sendToWindow(overlayWindow, 'ctx', getOverlayContextPayload());
}

function scheduleBroadcastDesktopState() {
  if (broadcastDesktopTimer) {
    clearTimeout(broadcastDesktopTimer);
  }
  broadcastDesktopTimer = setTimeout(() => {
    broadcastDesktopTimer = null;
    broadcastDesktopState();
  }, BROADCAST_DEBOUNCE_MS);
}

function notifyMode() {
  sendToWindow(overlayWindow, 'overlay-mode', overlayMode);
}

function notifyBoundsChanged() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const bounds = overlayWindow.getBounds();
  sendToWindow(overlayWindow, 'overlay-bounds-changed', {
    mode: overlayMode,
    x: bounds.x,
    y: bounds.y,
  });
}

function resizeOverlayToMode(nextMode) {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  overlayMode = nextMode;
  if (nextMode === 'expanded') {
    setExpandedBounds();
    overlayWindow.show();
    overlayWindow.focus();
    sendToWindow(overlayWindow, 'focus-input');
  } else {
    setCollapsedBounds();
    if (getShowFloatingOrb()) {
      overlayWindow.show();
    } else {
      overlayWindow.hide();
    }
  }
  notifyBoundsChanged();
}

/*
 * Overlay expand/collapse.
 *
 * The main process owns the window geometry and is the single source of truth
 * for `overlayMode`; the renderer only plays the morph animation. Previously the
 * shortcut flipped `overlayMode` and told the renderer, then waited for the
 * renderer to echo back before resizing — so if the renderer swallowed the
 * message (its own early-return guard could), main believed it was expanded
 * while the window was still orb-sized, and the next toggle went the wrong way.
 *
 * Expanding resizes immediately. Collapsing has to notify first, because the
 * exit animation needs the large window to play inside, so it is backed by a
 * watchdog in case the renderer never acknowledges.
 */

function requestExpand() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  clearTimeout(collapseWatchdog);
  collapseWatchdog = null;
  overlayMode = 'expanded';
  setExpandedBounds();
  overlayWindow.show();
  overlayWindow.focus();
  notifyMode();
  sendToWindow(overlayWindow, 'focus-input');
  notifyBoundsChanged();
}

function requestCollapse() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  overlayMode = 'collapsed';
  notifyMode();
  clearTimeout(collapseWatchdog);
  collapseWatchdog = setTimeout(() => {
    collapseWatchdog = null;
    // The renderer never acked its exit animation (reloaded, crashed, or the
    // animation never fired). Reconcile the window to the mode main believes.
    if (overlayMode === 'collapsed') resizeOverlayToMode('collapsed');
  }, COLLAPSE_WATCHDOG_MS);
}

function toggleOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (overlayMode === 'expanded') requestCollapse();
  else requestExpand();
}

function focusOrb() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (getShowFloatingOrb()) {
    overlayWindow.show();
    overlayWindow.focus();
    return;
  }
  // Orb is hidden while collapsed: open the chat panel directly. Drive the
  // renderer into expanded mode (same path as Ctrl+Q) via notifyMode() —
  // resizing the window alone leaves the renderer in 'collapsed', so it would
  // paint a stray orb in a panel-sized window instead of the chat.
  overlayMode = 'expanded';
  setExpandedBounds();
  overlayWindow.show();
  overlayWindow.focus();
  notifyMode();
}

/**
 * Show the manager window, recreating it if it has been closed.
 *
 * This used to early-return when the window was gone, which made settings
 * permanently unreachable on Windows and Linux: the only path that recreated it
 * was `app.on('activate')`, which is macOS-only. Combined with a frameless,
 * skipTaskbar overlay it left the app running with no reachable window at all.
 *
 * Self-healing here also fixes `second-instance` and the `sideflow://manager`
 * deep link, both of which routed through this function.
 *
 * @param {'settings' | 'dashboard' | null} [navigateTo]
 */
function showManagerWindow(navigateTo = null) {
  if (!managerWindow || managerWindow.isDestroyed()) {
    createManagerWindow(navigateTo);
    return;
  }
  if (managerWindow.isMinimized()) managerWindow.restore();
  managerWindow.show();
  managerWindow.focus();
  if (navigateTo) sendToWindow(managerWindow, 'manager-navigate', navigateTo);
}

function openUserDataFolder() {
  shell.openPath(app.getPath('userData'));
}

/**
 * Register the global show/hide shortcut, replacing any previous one.
 *
 * Registration genuinely fails when another application already owns the
 * combination, and it used to fail with only a console.warn while the UI kept
 * telling the user the shortcut worked. The outcome is recorded in
 * `runtimeStatus` so Settings can say so.
 *
 * @param {string | undefined} accelerator
 * @returns {boolean} whether registration succeeded
 */
function registerToggleShortcut(accelerator) {
  const next = typeof accelerator === 'string' && accelerator ? accelerator : DEFAULT_SHORTCUT;
  const previous = runtimeStatus.shortcut.accelerator;

  if (previous) {
    try {
      globalShortcut.unregister(previous);
    } catch {
      // Unregistering something that was never registered is not an error.
    }
  }

  let registered = false;
  let error = null;
  try {
    registered = globalShortcut.register(next, toggleOverlay);
    if (!registered) error = 'already_taken';
  } catch (err) {
    error = err instanceof Error ? err.message : 'invalid_accelerator';
  }

  runtimeStatus.shortcut = { accelerator: next, registered, error };
  if (!registered) {
    console.warn(`[SideFlow] Global shortcut "${next}" could not be registered (${error}).`);
  }
  return registered;
}

/** The one path that actually exits. Everything else just hides a window. */
function quitApp() {
  isQuitting = true;
  app.quit();
}

/**
 * Callbacks the tray menu is built from. Defined once so the menu can be
 * rebuilt on every state broadcast without re-deriving them.
 */
const trayHandlers = {
  electronDir: __dirname,
  onToggleOverlay: () => toggleOverlay(),
  onOpenSettings: () => showManagerWindow('settings'),
  onOpenDataFolder: openUserDataFolder,
  getShowFloatingOrb,
  onSetShowFloatingOrb: (show) => {
    desktopStore.setPreferences({ showFloatingOrb: show });
    applyFloatingOrbVisibility();
    scheduleBroadcastDesktopState();
  },
  getExtensionStatus: () => {
    const ext = desktopStore.getState().extension ?? {};
    return { connected: Boolean(ext.connected), clients: Number(ext.clients) || 0 };
  },
  onQuit: quitApp,
};

/**
 * On Windows the tray icon is usually hidden behind the overflow chevron, so a
 * user who closes the manager window can reasonably conclude the app is gone.
 * Tell them once where it went.
 */
function maybeShowTrayHint() {
  if (process.platform === 'darwin') return;
  if (desktopStore.getState().preferences?.trayHintShown) return;
  if (!Notification.isSupported()) return;

  try {
    new Notification({
      title: 'SideFlow is still running',
      body: 'It lives in the system tray. Right-click the tray icon for settings or to quit.',
    }).show();
  } catch (err) {
    console.warn('[SideFlow] Could not show the tray hint notification:', err);
  }
  desktopStore.setPreferences({ trayHintShown: true });
}

function registerAppProtocol() {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(APP_PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
    return;
  }
  app.setAsDefaultProtocolClient(APP_PROTOCOL);
}

function createOverlayWindow() {
  readSavedState();
  const start = getCurrentOrbPosition();
  overlayWindow = new BrowserWindow({
    x: start.x,
    y: start.y,
    width: ORB_SIZE.width,
    height: ORB_SIZE.height,
    frame: false,
    transparent: true,
    roundedCorners: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: '#00000000',
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === 'darwin') {
    overlayWindow.setAlwaysOnTop(true, 'floating');
    overlayWindow.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
    });
  } else if (process.platform === 'linux') {
    overlayWindow.setVisibleOnAllWorkspaces(true);
  }

  loadRenderer(overlayWindow, 'overlay');

  // The overlay is the app's persistent presence. Closing it (Cmd+W, a window
  // manager close, a stray shortcut) should hide it, not destroy it — the tray
  // is what actually quits.
  overlayWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    overlayWindow.hide();
    overlayMode = 'collapsed';
  });

  overlayWindow.once('ready-to-show', () => {
    applyFloatingOrbVisibility();
    notifyMode();
    scheduleBroadcastDesktopState();
  });
}

/**
 * @param {'settings' | 'dashboard' | null} [navigateTo]
 */
function createManagerWindow(navigateTo = null) {
  managerWindow = new BrowserWindow({
    width: MANAGER_SIZE.width,
    height: MANAGER_SIZE.height,
    minWidth: 1100,
    minHeight: 760,
    title: 'SideFlow Desktop',
    backgroundColor: '#0a111d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadRenderer(managerWindow, 'manager');
  managerWindow.once('ready-to-show', () => {
    managerWindow.show();
    if (navigateTo) sendToWindow(managerWindow, 'manager-navigate', navigateTo);
    scheduleBroadcastDesktopState();
  });
  managerWindow.on('closed', () => {
    managerWindow = null;
    // First time the user closes this window, tell them the app is still alive
    // in the tray — otherwise it looks like it quit.
    maybeShowTrayHint();
  });

  // Re-attach the Windows/Linux window menu, which is per-window rather than
  // global, whenever the window is recreated.
  installAppMenu({
    managerWindow,
    onOpenSettings: () => showManagerWindow('settings'),
    onToggleOverlay: toggleOverlay,
    onOpenDataFolder: openUserDataFolder,
    onQuit: quitApp,
  });
}

/**
 * Unpacked dev: skip the lock so a second `npm run dev` still runs Electron (otherwise the new process exits immediately and the WebSocket never starts). Packaged app always uses a single instance. Set SIDEFLOW_SINGLE_INSTANCE=1 in dev to test the real second-instance path.
 */
const skipSingleInstanceLock =
  !app.isPackaged &&
  process.env.NODE_ENV === 'development' &&
  process.env.SIDEFLOW_SINGLE_INSTANCE !== '1';
const singleInstanceLock = skipSingleInstanceLock ? true : app.requestSingleInstanceLock();

if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const protocolArg = commandLine.find(
      (arg) => typeof arg === 'string' && arg.startsWith(`${APP_PROTOCOL}://`),
    );
    if (protocolArg && handleProtocolUrl(protocolArg)) return;
    showManagerWindow();
    focusOrb();
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleProtocolUrl(url);
  });

  app
    .whenReady()
    .then(() => {
      registerAppProtocol();
      createOverlayWindow();
      createManagerWindow();
      wsServer = startExtensionBridge({
        desktopStore,
        scheduleBroadcast: scheduleBroadcastDesktopState,
        getBridgeToken: getOrCreateBridgeToken,
        electronApp: app,
      });

      let nmElectronDir = __dirname;
      if (app.isPackaged) {
        const unpackedElectron = path.join(process.resourcesPath, 'app.asar.unpacked', 'electron');
        const hostJs = path.join(unpackedElectron, 'native-host', 'sideflow-native-host.js');
        if (fs.existsSync(hostJs)) {
          nmElectronDir = unpackedElectron;
        }
      }
      // Record the outcome. These writes used to fail with only a console.warn,
      // leaving the extension unable to connect while the UI showed an eternal
      // amber "Waiting for extension" with no explanation.
      runtimeStatus.nativeMessaging = registerNativeMessagingHosts({
        electronDir: nmElectronDir,
        userDataDir: app.getPath('userData'),
        execPath: process.execPath,
      });

      // Detect up front rather than at the moment the user pastes a key. On
      // Linux without a running keyring daemon this is false, and SideFlow
      // deliberately refuses to store keys in plaintext — so Settings needs to
      // warn before the user types anything.
      try {
        runtimeStatus.secureStorage = {
          available: safeStorage.isEncryptionAvailable(),
          backend:
            process.platform === 'linux' &&
            typeof safeStorage.getSelectedStorageBackend === 'function'
              ? safeStorage.getSelectedStorageBackend()
              : null,
        };
      } catch {
        runtimeStatus.secureStorage = { available: false, backend: null };
      }

      installAppMenu({
        managerWindow,
        onOpenSettings: () => showManagerWindow('settings'),
        onToggleOverlay: toggleOverlay,
        onOpenDataFolder: openUserDataFolder,
        onQuit: quitApp,
      });

      createTray(trayHandlers);

      const initialProtocolArg = process.argv.find(
        (arg) => typeof arg === 'string' && arg.startsWith(`${APP_PROTOCOL}://`),
      );
      if (pendingProtocolUrl) {
        const queuedUrl = pendingProtocolUrl;
        pendingProtocolUrl = null;
        handleProtocolUrl(queuedUrl);
      } else if (initialProtocolArg) {
        handleProtocolUrl(initialProtocolArg);
      }

      function isTrustedSender(event) {
        const senderId = event?.sender?.id;
        const overlayId =
          overlayWindow && !overlayWindow.isDestroyed() ? overlayWindow.webContents.id : null;
        const managerId =
          managerWindow && !managerWindow.isDestroyed() ? managerWindow.webContents.id : null;
        return senderId != null && (senderId === overlayId || senderId === managerId);
      }

      registerToggleShortcut(desktopStore.getState().preferences?.toggleShortcut);

      ipcMain.handle('desktop-launch-orb', (event) => {
        if (!isTrustedSender(event)) return;
        focusOrb();
      });

      ipcMain.handle('models-get-state', (event) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.getPublicState();
        return {
          models: state.connectedModels.map((model) => ({
            id: model.id,
            label: model.label,
          })),
          selectedId: state.selectedModelId,
        };
      });

      ipcMain.on('models-set-selected', (event, payload) => {
        if (!isTrustedSender(event)) return;
        desktopStore.setSelectedModel(payload ?? {});
        syncOllamaRuntime();
        scheduleBroadcastDesktopState();
      });

      ipcMain.handle('overlay-get-expansion-info', (event) => {
        if (!isTrustedSender(event)) return null;
        return getExpansionInfo();
      });
      // These are acknowledgements, not commands. Main already owns the mode;
      // the renderer reports that its animation is done so the window can be
      // reconciled. Both are idempotent so a duplicate ack is harmless.
      ipcMain.on('overlay-expand', (event) => {
        if (!isTrustedSender(event)) return;
        if (overlayMode === 'expanded') return;
        requestExpand();
      });
      ipcMain.on('overlay-collapse', (event) => {
        if (!isTrustedSender(event)) return;
        clearTimeout(collapseWatchdog);
        collapseWatchdog = null;
        resizeOverlayToMode('collapsed');
      });

      ipcMain.handle('overlay-move', (event, coords) => {
        if (!isTrustedSender(event)) return { x: 0, y: 0 };
        if (!overlayWindow) return { x: 0, y: 0 };
        const x = Number(coords?.x);
        const y = Number(coords?.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          const b = overlayWindow.getBounds();
          return { x: b.x, y: b.y };
        }
        const w = overlayMode === 'expanded' ? OVERLAY_PANEL_SIZE.width : ORB_SIZE.width;
        const h = overlayMode === 'expanded' ? OVERLAY_PANEL_SIZE.height : ORB_SIZE.height;
        const clamped = clampToAllDisplays(x, y, w, h);
        overlayWindow.setPosition(clamped.x, clamped.y, false);
        if (overlayMode === 'expanded') {
          const ox = Math.round(clamped.x + OVERLAY_PANEL_SIZE.width / 2 - ORB_SIZE.width / 2);
          const oy = Math.round(clamped.y + OVERLAY_PANEL_SIZE.height / 2 - ORB_SIZE.height / 2);
          orbPosition = clampToAllDisplays(ox, oy, ORB_SIZE.width, ORB_SIZE.height);
        } else {
          orbPosition = clamped;
        }
        notifyBoundsChanged();
        return clamped;
      });

      ipcMain.on('overlay-save-position', (event) => {
        if (!isTrustedSender(event)) return;
        saveState();
      });

      ipcMain.handle('desktop-set-preferences', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.setPreferences(payload ?? {});
        scheduleBroadcastDesktopState();
        applyFloatingOrbVisibility();
        notifyMode();
        return state;
      });

      ipcMain.handle('desktop-get-state', (event) => {
        if (!isTrustedSender(event)) return null;
        return { ...desktopStore.getPublicState(), runtime: runtimeStatus };
      });

      ipcMain.handle('desktop-set-shortcut', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const accelerator =
          typeof payload?.accelerator === 'string' ? payload.accelerator.trim() : '';
        registerToggleShortcut(accelerator || DEFAULT_SHORTCUT);
        // Persist whatever was asked for even if registration failed, so the
        // choice survives a restart where the conflicting app may not be running.
        const state = desktopStore.setPreferences({
          toggleShortcut: accelerator || DEFAULT_SHORTCUT,
        });
        scheduleBroadcastDesktopState();
        return { ...state, runtime: runtimeStatus };
      });

      ipcMain.handle('desktop-set-settings', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.setSettings(payload ?? {});
        scheduleBroadcastDesktopState();
        return { ...state, runtime: runtimeStatus };
      });

      ipcMain.handle('desktop-reset-onboarding', (event) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.resetOnboarding();
        scheduleBroadcastDesktopState();
        return { ...state, runtime: runtimeStatus };
      });

      /**
       * One cheap, non-streaming call to prove the key and base URL actually
       * work. Without it a typo'd key reads "Configured" until the first real
       * question fails with something unhelpful.
       */
      ipcMain.handle('desktop-test-provider', async (event, payload) => {
        if (!isTrustedSender(event)) return { ok: false, error: 'untrusted' };
        const providerId = typeof payload?.providerId === 'string' ? payload.providerId : '';
        const state = desktopStore.getState();
        const provider = state.providers.find((p) => p.id === providerId);
        if (!provider) return { ok: false, error: 'Provider is not configured yet.' };

        const model =
          state.connectedModels.find((m) => m.providerId === providerId) ??
          state.connectedModels[0];
        if (!model) {
          return { ok: false, error: 'Add a model for this provider first.' };
        }

        const startedAt = Date.now();
        try {
          await streamInference({
            messages: [new HumanMessage('Reply with the single word: ok')],
            apiKey: desktopStore.getApiKeyForProvider(providerId),
            providerId,
            modelId: model.modelId ?? model.id,
            apiBaseUrl: provider.apiBaseUrl,
            onChunk: () => {},
            maxTokens: 5,
            signal: AbortSignal.timeout(20000),
          });
          return { ok: true, latencyMs: Date.now() - startedAt, error: null };
        } catch (err) {
          return {
            ok: false,
            latencyMs: Date.now() - startedAt,
            error: err instanceof Error ? err.message : 'Request failed',
          };
        }
      });

      ipcMain.handle('desktop-export-data', async (event, payload) => {
        if (!isTrustedSender(event)) return { ok: false };
        const includeConversations = payload?.includeConversations !== false;
        const suggested = includeConversations ? 'sideflow-export.json' : 'sideflow-settings.json';
        const { canceled, filePath } = await dialog.showSaveDialog({
          title: 'Export SideFlow data',
          defaultPath: suggested,
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (canceled || !filePath) return { ok: false, canceled: true };
        try {
          fs.writeFileSync(
            filePath,
            JSON.stringify(desktopStore.exportData({ includeConversations }), null, 2),
            'utf8',
          );
          return { ok: true, path: filePath };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Write failed' };
        }
      });

      ipcMain.handle('desktop-clear-all-data', async (event) => {
        if (!isTrustedSender(event)) return { ok: false };
        // Destructive and irreversible, so the confirmation lives in the main
        // process where it cannot be bypassed, and Cancel is the default.
        const { response } = await dialog.showMessageBox({
          type: 'warning',
          buttons: ['Cancel', 'Delete everything'],
          defaultId: 0,
          cancelId: 0,
          title: 'Clear all SideFlow data?',
          message: 'Delete all conversations, settings and stored API keys?',
          detail:
            'This cannot be undone. SideFlow will restart into first-run setup.\n\n' +
            'Consider exporting first.',
        });
        if (response !== 1) return { ok: false, canceled: true };

        desktopStore.clearAllData();
        app.relaunch();
        isQuitting = true;
        app.exit(0);
        return { ok: true };
      });

      ipcMain.handle('desktop-open-user-data', (event) => {
        if (!isTrustedSender(event)) return;
        openUserDataFolder();
      });

      ipcMain.on('overlay-open-settings', (event) => {
        if (!isTrustedSender(event)) return;
        showManagerWindow('settings');
      });

      ipcMain.handle('desktop-save-api-key', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        // Returns { state, result }: saving genuinely fails when the OS keychain
        // is unavailable, and the UI has to be able to say so rather than
        // silently showing the provider as still unconfigured.
        const outcome = desktopStore.saveApiKey(payload ?? {});
        scheduleBroadcastDesktopState();
        return { ...outcome, state: { ...outcome.state, runtime: runtimeStatus } };
      });

      ipcMain.handle('desktop-set-provider-config', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.setProviderConfig(payload ?? {});
        // A changed Ollama base URL means the previously pinned model is on the
        // old host; reconcile so keep-alive targets the right one.
        syncOllamaRuntime();
        scheduleBroadcastDesktopState();
        return { ...state, runtime: runtimeStatus };
      });

      ipcMain.handle('desktop-remove-api-key', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.removeApiKey(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-save-model', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.upsertModel(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-remove-model', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.removeModel(payload ?? {});
        syncOllamaRuntime();
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-list-ollama-models', async (event) => {
        if (!isTrustedSender(event)) return { ok: false, models: [], error: 'untrusted' };
        return listOllamaModels();
      });

      ipcMain.handle('desktop-set-active-conversation', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.setActiveConversation(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-complete-onboarding', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.completeOnboarding(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-delete-conversation', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.deleteConversation(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('assistant-ask', async (event, payload) => {
        if (!isTrustedSender(event)) return { ok: false, content: 'Untrusted sender.' };
        activeAssistantAbort?.abort();
        const controller = new AbortController();
        activeAssistantAbort = controller;
        try {
          return await runAssistantTurn(
            {
              desktopStore,
              onChunk: (text) => sendToWindow(overlayWindow, 'assistant-chunk', { text }),
              onDone: (fullText) => sendToWindow(overlayWindow, 'assistant-done', { fullText }),
              onError: (error) => sendToWindow(overlayWindow, 'assistant-error', { error }),
              onSideflowChatPersisted: scheduleBroadcastDesktopState,
              signal: controller.signal,
            },
            payload,
          );
        } finally {
          if (activeAssistantAbort === controller) activeAssistantAbort = null;
        }
      });

      ipcMain.on('assistant-cancel', (event) => {
        if (!isTrustedSender(event)) return;
        activeAssistantAbort?.abort();
      });

      ipcMain.handle('desktop-start-sideflow-chat', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.startNewSideflowChat(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-set-active-sideflow-chat', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.setActiveSideflowChat(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      ipcMain.handle('desktop-delete-sideflow-chat', (event, payload) => {
        if (!isTrustedSender(event)) return null;
        const state = desktopStore.deleteSideflowChat(payload ?? {});
        scheduleBroadcastDesktopState();
        return state;
      });

      const reclampToWorkArea = () => {
        if (!overlayWindow || overlayMode !== 'collapsed') return;
        const clamped = getCurrentOrbPosition();
        orbPosition = clamped;
        overlayWindow.setPosition(clamped.x, clamped.y, false);
        notifyBoundsChanged();
        saveState();
      };

      screen.on('display-removed', reclampToWorkArea);
      screen.on('display-metrics-changed', reclampToWorkArea);
      screen.on('display-added', reclampToWorkArea);

      app.on('activate', () => {
        showManagerWindow();
        focusOrb();
      });

      app.on('before-quit', (event) => {
        isQuitting = true;
        saveState();
        // The state write is debounced; force the last one out before exiting.
        desktopStore.flushPersist();
        destroyTray();
        if (wsServer) {
          wsServer.close();
          wsServer = null;
        }
        screen.removeListener('display-removed', reclampToWorkArea);
        screen.removeListener('display-metrics-changed', reclampToWorkArea);
        screen.removeListener('display-added', reclampToWorkArea);
        // Release any pinned Ollama model before exiting so it doesn't linger in
        // memory (keep_alive: -1) after SideFlow is gone. Defer the quit until the
        // unload request is sent; nulling the id makes the re-entrant quit a no-op.
        if (warmedOllamaModelId) {
          event.preventDefault();
          const modelId = warmedOllamaModelId;
          warmedOllamaModelId = null;
          setOllamaKeepAlive(modelId, 0).finally(() => app.quit());
        }
      });
    })
    .catch((err) => {
      console.error('[SideFlow] App startup failed:', err);
    });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  // Never auto-quit. SideFlow lives in the tray on every platform, and the
  // overlay is frameless + skipTaskbar, so quitting when the last window closes
  // would make closing the manager window terminate the app while the user was
  // still expecting the shortcut to work. Quit is an explicit action now:
  // tray > Quit, the File/App menu, or Cmd+Q.
  app.on('window-all-closed', () => {});
}
