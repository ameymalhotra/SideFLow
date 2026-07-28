const { Menu, app, shell } = require('electron');

const DOCS_URL = 'https://github.com/ameymalhotra/SideFlow#readme';
const ISSUES_URL = 'https://github.com/ameymalhotra/SideFlow/issues';
const TROUBLESHOOTING_URL =
  'https://github.com/ameymalhotra/SideFlow/blob/main/docs/troubleshooting.md';

/**
 * Builds the application menu.
 *
 * This is not cosmetic. Electron only wires the standard editing accelerators
 * (Cmd/Ctrl+C, +V, +A, +Z) through menu items with the corresponding `role`.
 * With no menu at all, **paste does not work in any input in the app** — and
 * pasting an API key is the very first thing a new user does.
 *
 * On macOS a menu bar is mandatory anyway. On Windows and Linux the manager
 * window gets its own menu instead, which also doubles as a second way out of
 * the app if the tray icon is hidden in an overflow area.
 *
 * @param {object} opts
 * @param {() => void} opts.onOpenSettings
 * @param {() => void} opts.onToggleOverlay
 * @param {() => void} opts.onOpenDataFolder
 * @param {() => void} opts.onQuit
 * @returns {Electron.Menu}
 */
function buildAppMenu({ onOpenSettings, onToggleOverlay, onOpenDataFolder, onQuit }) {
  const isMac = process.platform === 'darwin';

  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [];

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: 'Settings…',
          accelerator: 'CmdOrCtrl+,',
          click: onOpenSettings,
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { label: 'Quit SideFlow', accelerator: 'Cmd+Q', click: onQuit },
      ],
    });
  } else {
    template.push({
      label: '&File',
      submenu: [
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: onOpenSettings },
        { label: 'Open Data Folder', click: onOpenDataFolder },
        { type: 'separator' },
        { label: 'Quit SideFlow', accelerator: 'CmdOrCtrl+Shift+Q', click: onQuit },
      ],
    });
  }

  // The reason this file exists. Every item here is a role, so Electron binds
  // the platform accelerator and the native clipboard behaviour.
  template.push({
    label: '&Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      ...(isMac
        ? [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'pasteAndMatchStyle' })]
        : []),
      { role: 'delete' },
      { type: 'separator' },
      { role: 'selectAll' },
    ],
  });

  template.push({
    label: '&View',
    submenu: [
      { label: 'Toggle SideFlow Overlay', click: onToggleOverlay },
      { type: 'separator' },
      { role: 'reload' },
      { role: 'forceReload' },
      { role: 'toggleDevTools' },
      { type: 'separator' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ],
  });

  if (isMac) {
    template.push({
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }],
    });
  }

  template.push({
    label: '&Help',
    submenu: [
      { label: 'Documentation', click: () => shell.openExternal(DOCS_URL) },
      { label: 'Troubleshooting', click: () => shell.openExternal(TROUBLESHOOTING_URL) },
      { label: 'Report an Issue', click: () => shell.openExternal(ISSUES_URL) },
      { type: 'separator' },
      { label: 'Open Data Folder', click: onOpenDataFolder },
    ],
  });

  return Menu.buildFromTemplate(template);
}

/**
 * Installs the menu. macOS gets a real application menu; elsewhere the menu is
 * attached to the manager window only, so the frameless always-on-top overlay
 * stays chrome-free.
 *
 * @param {object} opts
 * @param {Electron.BrowserWindow | null} opts.managerWindow
 * @param {() => void} opts.onOpenSettings
 * @param {() => void} opts.onToggleOverlay
 * @param {() => void} opts.onOpenDataFolder
 * @param {() => void} opts.onQuit
 */
function installAppMenu({ managerWindow, ...handlers }) {
  const menu = buildAppMenu(handlers);

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(menu);
    return;
  }

  Menu.setApplicationMenu(null);
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.setMenu(menu);
  }
}

module.exports = { buildAppMenu, installAppMenu };
