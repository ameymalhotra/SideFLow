/**
 * Copies the root package.json version into every workspace package.
 *
 * The desktop app and the extension always ship together, so they share one
 * version number. Run automatically by the npm `version` lifecycle hook; the
 * root `version` script stages the results.
 *
 * Usage: node scripts/sync-version.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACES = ['apps/desktop-overlay', 'apps/extension'];

const { version } = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
if (!version) {
  console.error('[sync-version] root package.json has no version');
  process.exit(1);
}

for (const workspace of WORKSPACES) {
  const manifestPath = join(repoRoot, workspace, 'package.json');
  const raw = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);

  if (manifest.version === version) {
    console.log(`[sync-version] ${workspace} already at ${version}`);
    continue;
  }

  // Rewrite in place rather than re-serializing the whole object, so key order
  // and formatting survive.
  const updated = raw.replace(
    /("version"\s*:\s*)"[^"]*"/,
    `$1"${version}"`,
  );
  if (updated === raw) {
    console.error(`[sync-version] could not find a version field in ${workspace}/package.json`);
    process.exit(1);
  }

  writeFileSync(manifestPath, updated);
  console.log(`[sync-version] ${workspace} ${manifest.version} -> ${version}`);
}
