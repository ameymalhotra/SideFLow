import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getBridgeTokenPath, getUserDataPath } from '../../electron/native-host/user-data-path.js';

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
