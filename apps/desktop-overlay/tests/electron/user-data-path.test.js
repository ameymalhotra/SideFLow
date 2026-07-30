import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getBridgeTokenPath,
  getUserDataPath,
  userDataFromArgv,
} from '../../electron/native-host/user-data-path.js';

const desktopRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * The native host runs in its own process without Electron, so it cannot call
 * app.getPath('userData') and instead reconstructs the path by hand. That makes
 * it a silent duplicate of a value Electron derives from package.json.
 */
describe('native host user-data path', () => {
  it('stays in sync with the package name Electron derives userData from', () => {
    const { name, productName } = JSON.parse(
      readFileSync(join(desktopRoot, 'package.json'), 'utf8'),
    );

    // Electron uses a top-level `productName` if present, falling back to `name`.
    // electron-builder's `build.productName` is a different field and does not
    // affect this. If a top-level productName is ever added, userData moves and
    // the native host silently reads no token — it only logs to a stream nobody
    // sees. Failing here is much louder than debugging that.
    const electronAppDir = productName ?? name;

    expect(getUserDataPath().split(/[\\/]/).pop()).toBe(electronAppDir);
  });

  it('resolves an absolute path on this platform', () => {
    const p = getUserDataPath();
    expect(p).toBeTruthy();
    expect(p.startsWith('/') || /^[A-Za-z]:/.test(p)).toBe(true);
  });

  it('puts the bridge token inside the user-data directory', () => {
    expect(getBridgeTokenPath()).toBe(join(getUserDataPath(), 'bridge-token.json'));
  });
});

/**
 * A dev build and an installed build no longer share a user-data directory, so
 * the host can no longer reconstruct the path from a hardcoded app name — the
 * launcher tells it which one the running app actually uses.
 */
describe('user-data directory from the launcher', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
  });

  it('uses the directory the launcher passed', () => {
    process.argv = [...originalArgv, '--sideflow-user-data=/tmp/sideflow-desktop-dev'];
    expect(getUserDataPath()).toBe('/tmp/sideflow-desktop-dev');
  });

  it('ignores the browser arguments Chrome appends alongside it', () => {
    process.argv = [
      ...originalArgv,
      '--sideflow-user-data=/tmp/sf-data',
      'chrome-extension://mjciggeibjlglhiamfclofgcmgmjpbee/',
      '--parent-window=0',
    ];
    expect(userDataFromArgv()).toBe('/tmp/sf-data');
  });

  it('handles a path containing spaces, which macOS paths routinely do', () => {
    process.argv = [
      ...originalArgv,
      '--sideflow-user-data=/Users/x/Library/Application Support/sideflow-desktop',
    ];
    expect(userDataFromArgv()).toBe('/Users/x/Library/Application Support/sideflow-desktop');
  });

  it('falls back to the platform default when the flag is absent', () => {
    // Keeps a launcher written by an older build working.
    process.argv = [...originalArgv];
    expect(userDataFromArgv()).toBeNull();
    expect(getUserDataPath()).toContain('sideflow-desktop');
  });

  it('falls back when the flag is present but empty', () => {
    process.argv = [...originalArgv, '--sideflow-user-data='];
    expect(userDataFromArgv()).toBeNull();
  });

  it('puts the bridge token inside whichever directory was resolved', () => {
    process.argv = [...originalArgv, '--sideflow-user-data=/tmp/sf-data'];
    expect(getBridgeTokenPath()).toBe('/tmp/sf-data/bridge-token.json');
  });
});
