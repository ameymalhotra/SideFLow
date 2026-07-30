const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const HOST_NAME = 'com.sideflow.nmh';

/** Profile subdir names a Chromium user-data dir can contain (Chrome 110+ also reads per-profile NMH dirs). */
const PROFILE_SUBDIRS = [
  'Default',
  'Profile 1',
  'Profile 2',
  'Profile 3',
  'Profile 4',
  'Profile 5',
];

/**
 * Directories where Chrome/Chromium/Edge look for Native Messaging host manifests
 * on macOS and Linux (Windows uses the registry instead — see registerWindowsHosts).
 *
 * Chrome historically reads from the user-data-level `NativeMessagingHosts/` dir, but
 * since Chrome 110+ it ALSO reads from `<user-data>/<Profile>/NativeMessagingHosts/`,
 * and the per-profile entry can take precedence. We register in both so the host is
 * discoverable regardless of which lookup path the current Chrome build prefers.
 *
 * @param {string} home
 * @param {NodeJS.Platform} platform
 */
function getNativeMessagingHostDirs(home, platform) {
  /** @type {string[]} */
  const userDataRoots = [];
  if (platform === 'darwin') {
    const base = (seg) => path.join(home, 'Library', 'Application Support', ...seg);
    userDataRoots.push(
      base(['Google', 'Chrome']),
      base(['Google', 'Chrome Beta']),
      base(['Google', 'Chrome Canary']),
      base(['Chromium']),
      base(['Microsoft Edge']),
      base(['BraveSoftware', 'Brave-Browser']),
      base(['Arc', 'User Data']),
      base(['Vivaldi']),
    );
  } else {
    const config = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    userDataRoots.push(
      path.join(config, 'google-chrome'),
      path.join(config, 'google-chrome-beta'),
      path.join(config, 'chromium'),
      path.join(config, 'microsoft-edge'),
      path.join(config, 'BraveSoftware', 'Brave-Browser'),
      path.join(config, 'vivaldi'),
      path.join(config, 'arc', 'User Data'),
    );
  }

  const dirs = [];
  for (const root of userDataRoots) {
    dirs.push(path.join(root, 'NativeMessagingHosts'));
    for (const profile of PROFILE_SUBDIRS) {
      const profilePath = path.join(root, profile);
      try {
        if (fs.existsSync(profilePath)) {
          dirs.push(path.join(profilePath, 'NativeMessagingHosts'));
        }
      } catch {
        /* ignore */
      }
    }
  }
  return dirs;
}

/**
 * Windows registry roots that map a host name -> manifest path. Each browser
 * family reads its own `Software\<Vendor>\NativeMessagingHosts\<host>` key under
 * HKCU; we register the host under all of them so any installed Chromium works.
 */
const WINDOWS_REGISTRY_KEYS = [
  'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts',
  'HKCU\\Software\\Chromium\\NativeMessagingHosts',
  'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts',
  'HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts',
];

/**
 * Resolves the actual on-disk path of the native host script. In a packaged
 * build `electronDir` already points at `app.asar.unpacked/electron` (see
 * main.js), so the host and its sibling modules are real files on disk.
 *
 * @param {string} electronDir
 */
function getHostScriptPath(electronDir) {
  return path.join(electronDir, 'native-host', 'sideflow-native-host.js');
}

function readAllowedOrigins(electronDir) {
  const p = path.join(electronDir, 'native-host', 'allowed-origins.json');
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(raw.origins)) {
      return raw.origins.filter(
        (o) => typeof o === 'string' && o.startsWith('chrome-extension://'),
      );
    }
  } catch {
    /* missing */
  }
  return [];
}

/**
 * Writes a launcher that runs the native host through the bundled Electron
 * binary in Node mode (`ELECTRON_RUN_AS_NODE=1`). This removes any dependency
 * on the user having Node installed and avoids PATH-discovery hacks: a
 * downloaded SideFlow ships its own runtime.
 *
 * The launcher is written into the (writable) userData dir rather than the app
 * bundle, which on macOS is read-only/signed.
 *
 * The launcher also passes the user-data directory to the host. The host runs in
 * its own process, spawned by the browser, so it cannot ask Electron where the
 * data lives — it previously reconstructed the path from a hardcoded app name,
 * which broke the moment dev and packaged builds stopped sharing one directory.
 * Whichever app wrote the launcher is the one the host should talk to.
 *
 * @param {{ userDataDir: string, execPath: string, hostScript: string }} opts
 * @returns {string} absolute path to the launcher Chrome should spawn
 */
function writeHostLauncher({ userDataDir, execPath, hostScript }) {
  const launcherDir = path.join(userDataDir, 'native-host');
  fs.mkdirSync(launcherDir, { recursive: true });

  if (process.platform === 'win32') {
    const launcher = path.join(launcherDir, `${HOST_NAME}.launch.cmd`);
    const body = [
      '@echo off',
      'set ELECTRON_RUN_AS_NODE=1',
      `"${execPath}" "${hostScript}" "--sideflow-user-data=${userDataDir}" %*`,
      '',
    ].join('\r\n');
    fs.writeFileSync(launcher, body, 'utf8');
    return launcher;
  }

  const launcher = path.join(launcherDir, `${HOST_NAME}.launch.sh`);
  const body = [
    '#!/bin/sh',
    '# Auto-generated by SideFlow Desktop. Runs the Native Messaging host through',
    "# the app's bundled Electron runtime (ELECTRON_RUN_AS_NODE) so no system Node",
    '# is required. Regenerated on every launch to track the install location.',
    'export ELECTRON_RUN_AS_NODE=1',
    `exec "${execPath}" "${hostScript}" "--sideflow-user-data=${userDataDir}" "$@"`,
    '',
  ].join('\n');
  fs.writeFileSync(launcher, body, 'utf8');
  fs.chmodSync(launcher, 0o755);
  return launcher;
}

/**
 * Windows: point each browser's registry key at the manifest file. macOS/Linux
 * discover the manifest by scanning directories, but Windows Chromium reads the
 * manifest path from HKCU and ignores file-based manifests entirely.
 *
 * @param {string} manifestPath
 */
function registerWindowsHosts(manifestPath) {
  let registered = 0;
  for (const root of WINDOWS_REGISTRY_KEYS) {
    const key = `${root}\\${HOST_NAME}`;
    try {
      execFileSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'], {
        stdio: 'ignore',
      });
      registered++;
    } catch (err) {
      console.warn('SideFlow: could not write registry key', key, err.message);
    }
  }
  return registered;
}

/**
 * Writes Native Messaging host manifests (and on Windows, registry keys) so
 * Chrome can spawn the bridge. Safe to call on every app launch — it refreshes
 * the launcher with the current install path and regenerates manifests.
 *
 * Returns a result rather than failing silently. Every failure path here used
 * to be a `console.warn` + `return`, which left the extension permanently
 * unable to connect while the UI showed an indefinite "Waiting for extension"
 * with nothing to act on. The caller stores this so Settings can say what
 * actually went wrong.
 *
 * @param {{ electronDir: string, userDataDir: string, execPath?: string }} opts
 * @returns {{ ok: boolean, written: string[], errors: string[] }}
 */
function registerNativeMessagingHosts({ electronDir, userDataDir, execPath = process.execPath }) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const written = [];
  const fail = (message) => {
    console.warn(`[SideFlow] ${message}`);
    errors.push(message);
    return { ok: false, written, errors };
  };

  const origins = readAllowedOrigins(electronDir);
  if (origins.length === 0) {
    return fail(
      'allowed-origins.json lists no extension origins, so the browser extension cannot be authorized.',
    );
  }

  const hostScript = getHostScriptPath(electronDir);
  if (!fs.existsSync(hostScript)) {
    return fail(`Native host script not found at ${hostScript}.`);
  }

  let launcherPath;
  try {
    launcherPath = writeHostLauncher({ userDataDir, execPath, hostScript });
  } catch (err) {
    return fail(`Could not write the native host launcher: ${err.message}`);
  }

  const manifest = {
    name: HOST_NAME,
    // Required by Chrome's manifest parser. A missing/invalid description makes
    // NativeMessagingHostManifest::Parse fail, which Chrome surfaces to the
    // extension as the misleading "Specified native messaging host not found".
    description: 'SideFlow Desktop native messaging bridge',
    path: path.resolve(launcherPath),
    type: 'stdio',
    allowed_origins: origins,
  };
  const json = JSON.stringify(manifest, null, 2);
  const fileName = `${HOST_NAME}.json`;

  if (process.platform === 'win32') {
    // Windows: persist the manifest in userData and point the registry at it.
    const manifestPath = path.join(userDataDir, 'native-host', fileName);
    try {
      fs.writeFileSync(manifestPath, json, 'utf8');
    } catch (err) {
      return fail(`Could not write the native messaging manifest: ${err.message}`);
    }
    const count = registerWindowsHosts(manifestPath);
    if (count === 0) {
      return fail('Could not write any HKCU registry key, so no browser can find the native host.');
    }
    written.push(manifestPath);
    console.log(
      `[SideFlow] Registered native messaging host '${HOST_NAME}' in ${count} registry location(s).`,
    );
    console.log(`  manifest: ${manifestPath}`);
    console.log(`  launcher: ${launcherPath}`);
    return { ok: true, written, errors };
  }

  // macOS / Linux: drop the manifest into each browser's NativeMessagingHosts dir.
  const dirs = getNativeMessagingHostDirs(os.homedir(), process.platform);
  for (const dir of dirs) {
    // Only register with browsers that are actually installed. Creating the
    // NativeMessagingHosts directory unconditionally litters config folders for
    // browsers the user does not have, on every single launch.
    const browserRoot = path.dirname(dir);
    if (!fs.existsSync(browserRoot)) continue;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const target = path.join(dir, fileName);
      fs.writeFileSync(target, json, 'utf8');
      written.push(target);
    } catch (err) {
      const message = `Could not write the native messaging manifest to ${dir}: ${err.message}`;
      console.warn(`[SideFlow] ${message}`);
      errors.push(message);
    }
  }
  if (written.length === 0) {
    return fail(
      'Could not write a native messaging manifest to any browser profile, so the ' +
        'extension will never be able to connect. Is a Chromium-based browser installed?',
    );
  }

  console.log(`[SideFlow] Registered native messaging host '${HOST_NAME}' -> ${manifest.path}`);
  for (const target of written) {
    console.log(`  manifest: ${target}`);
  }
  return { ok: true, written, errors };
}

module.exports = {
  registerNativeMessagingHosts,
  getHostScriptPath,
  readAllowedOrigins,
  HOST_NAME,
};
