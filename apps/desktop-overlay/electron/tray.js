const path = require('node:path');
const { Menu, Tray, nativeImage } = require('electron');

let tray = null;

/**
 * Resolve the tray image.
 *
 * macOS uses a template image (black + alpha) so the menu bar can recolour it
 * for light/dark. Windows and Linux use the regular app icon, scaled.
 *
 * @param {string} electronDir
 * @returns {Electron.NativeImage}
 */
function loadTrayImage(electronDir) {
  const buildDir = path.join(electronDir, '..', 'build');
  const isMac = process.platform === 'darwin';

  const file = isMac
    ? path.join(buildDir, 'tray', 'trayTemplate.png')
    : path.join(buildDir, 'icons', '32x32.png');

  const image = nativeImage.createFromPath(file);
  if (image.isEmpty()) {
    // Better a visible-but-wrong icon than no tray at all: without a tray there
    // is no way to quit on Windows or Linux once the manager window is closed.
    console.warn('[SideFlow] Tray image missing at', file);
    return nativeImage.createFromPath(path.join(buildDir, 'icons', '32x32.png'));
  }

  if (isMac) image.setTemplateImage(true);
  return image;
}

/**
 * Create the system tray icon and its menu.
 *
 * The tray is what makes the app recoverable. The overlay is frameless and
 * `skipTaskbar`, so once the manager window is closed there is otherwise no
 * window to click and — on Windows and Linux, which have no `activate` event
 * and no application menu — no way to reopen settings or quit short of the
 * task manager.
 *
 * @param {object} opts
 * @param {string} opts.electronDir
 * @param {() => void} opts.onToggleOverlay
 * @param {() => void} opts.onOpenSettings
 * @param {() => void} opts.onOpenDataFolder
 * @param {() => boolean} opts.getShowFloatingOrb
 * @param {(show: boolean) => void} opts.onSetShowFloatingOrb
 * @param {() => { connected: boolean, clients: number }} opts.getExtensionStatus
 * @param {() => void} opts.onQuit
 * @returns {Electron.Tray | null}
 */
function createTray(opts) {
  const { electronDir, onToggleOverlay, getExtensionStatus } = opts;

  try {
    tray = new Tray(loadTrayImage(electronDir));
  } catch (err) {
    console.error('[SideFlow] Could not create the tray icon:', err);
    return null;
  }

  tray.setToolTip('SideFlow');
  rebuildTrayMenu(opts);

  if (process.platform === 'darwin') {
    // macOS convention: the icon opens the menu on either click.
    tray.setContextMenu(buildMenu(opts));
  } else {
    // Windows/Linux convention: left-click is the primary action.
    tray.on('click', () => onToggleOverlay());
    tray.on('right-click', () => tray?.popUpContextMenu(buildMenu(opts)));
  }

  const status = getExtensionStatus();
  tray.setToolTip(status.connected ? 'SideFlow — extension connected' : 'SideFlow');

  return tray;
}

/**
 * @param {Parameters<typeof createTray>[0]} opts
 * @returns {Electron.Menu}
 */
function buildMenu({
  onToggleOverlay,
  onOpenSettings,
  onOpenDataFolder,
  getShowFloatingOrb,
  onSetShowFloatingOrb,
  getExtensionStatus,
  onQuit,
}) {
  const status = getExtensionStatus();
  const extensionLabel = status.connected
    ? `Extension: connected${status.clients > 1 ? ` (${status.clients} tabs)` : ''}`
    : 'Extension: waiting…';

  return Menu.buildFromTemplate([
    { label: 'Open SideFlow', click: () => onToggleOverlay() },
    { label: 'Settings…', click: () => onOpenSettings() },
    { type: 'separator' },
    {
      label: 'Show floating orb',
      type: 'checkbox',
      checked: getShowFloatingOrb(),
      click: (item) => onSetShowFloatingOrb(item.checked),
    },
    // Disabled label, not an action — a passive status readout so the user can
    // tell "the extension never connected" from "the answer was bad".
    { label: extensionLabel, enabled: false },
    { type: 'separator' },
    { label: 'Open Data Folder', click: () => onOpenDataFolder() },
    { type: 'separator' },
    { label: 'Quit SideFlow', click: () => onQuit() },
  ]);
}

/**
 * Refresh the menu so the extension status and orb checkbox stay current.
 * Called from the already-debounced state broadcast.
 *
 * @param {Parameters<typeof createTray>[0]} opts
 */
function rebuildTrayMenu(opts) {
  if (!tray || tray.isDestroyed()) return;

  const status = opts.getExtensionStatus();
  tray.setToolTip(status.connected ? 'SideFlow — extension connected' : 'SideFlow');

  // On Windows/Linux the menu is built fresh on right-click, so only macOS
  // needs the attached menu replaced.
  if (process.platform === 'darwin') {
    tray.setContextMenu(buildMenu(opts));
  }
}

function destroyTray() {
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
}

module.exports = { createTray, rebuildTrayMenu, destroyTray };
