/**
 * Asserts the built extension manifest against the rest of the repo.
 *
 * Clone-and-run's whole reliability rests on one invariant: the extension ID
 * derived from the manifest `key` must equal the ID allowlisted in the
 * desktop's `allowed-origins.json`. If they drift, Chrome reports "Specified
 * native messaging host not found" — which points nowhere near the actual
 * cause — and native messaging is broken for every user, not just the person
 * who made the change.
 *
 * The rest of the checks cover the site list, which lives in four files and
 * was previously kept in sync by a comment.
 *
 * Usage: node scripts/assert-extension-manifest.mjs [path/to/manifest.json]
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath =
  process.argv[2] ?? join(repoRoot, 'apps/extension/dist/chrome-mv3/manifest.json');
const allowedOriginsPath = join(
  repoRoot,
  'apps/desktop-overlay/electron/native-host/allowed-origins.json',
);
const sitesPath = join(repoRoot, 'apps/extension/src/lib/sites.ts');

const failures = [];
const fail = (msg) => failures.push(msg);

/**
 * Chrome derives an extension ID from the SHA-256 of the DER-encoded public
 * key: take the first 16 bytes and map each hex digit 0-f onto a-p.
 */
function extensionIdFromKey(base64Key) {
  const digest = createHash('sha256').update(Buffer.from(base64Key, 'base64')).digest('hex');
  return [...digest.slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.error(`Could not read the built manifest at ${manifestPath}`);
  console.error('Run `npm run build:extension` first.');
  console.error(err.message);
  process.exit(1);
}

// --- 1. The extension ID must match the desktop's origin allowlist ----------

if (typeof manifest.key !== 'string' || !manifest.key) {
  fail(
    'manifest.key is missing. Without it an unpacked extension gets a random ID ' +
      'on every machine and native messaging cannot work. See wxt.config.ts.',
  );
} else {
  const derivedId = extensionIdFromKey(manifest.key);
  const { origins } = JSON.parse(readFileSync(allowedOriginsPath, 'utf8'));
  const expected = `chrome-extension://${derivedId}/`;

  if (!Array.isArray(origins) || origins.length === 0) {
    fail(`${allowedOriginsPath} has no origins. The native host will reject every connection.`);
  } else if (!origins.includes(expected)) {
    fail(
      `Extension ID mismatch.\n` +
        `  manifest.key derives to: ${expected}\n` +
        `  allowed-origins.json has: ${origins.join(', ')}\n` +
        `  Fix: update allowed-origins.json to include the derived origin, or restore the key.`,
    );
  }
}

// --- 2. host_permissions must match the runtime site list ------------------

const sitesSource = readFileSync(sitesPath, 'utf8');
const patternBlock = sitesSource.match(/CHAT_URL_PATTERNS\s*=\s*\[([\s\S]*?)\]/)?.[1];
if (!patternBlock) {
  fail(`Could not find CHAT_URL_PATTERNS in ${sitesPath}`);
} else {
  const expected = [...patternBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  const actual = [...(manifest.host_permissions ?? [])].sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    fail(
      `host_permissions do not match CHAT_URL_PATTERNS in sites.ts.\n` +
        `  manifest: ${actual.join(', ') || '(none)'}\n` +
        `  sites.ts: ${expected.join(', ')}`,
    );
  }
}

// --- 3. Permissions must be a deliberate set ------------------------------

// Listed explicitly so that widening the extension's access is a visible diff
// here rather than an unnoticed line in wxt.config.ts. Update this list in the
// same commit that adds a permission, and say why in the PR.
const EXPECTED_PERMISSIONS = ['alarms', 'nativeMessaging', 'scripting', 'storage', 'tabs'];
const actualPermissions = [...(manifest.permissions ?? [])].sort();
if (JSON.stringify(actualPermissions) !== JSON.stringify([...EXPECTED_PERMISSIONS].sort())) {
  fail(
    `Extension permissions changed.\n` +
      `  expected: ${EXPECTED_PERMISSIONS.join(', ')}\n` +
      `  actual:   ${actualPermissions.join(', ') || '(none)'}\n` +
      `  If this is intended, update EXPECTED_PERMISSIONS in this script too.`,
  );
}

// --- 4. Every chrome API the code uses must be permitted -------------------

/*
 * The check above pins the permission list, so it catches a permission being
 * *added*. It cannot catch one being *forgotten*, which is the more dangerous
 * direction: `chrome.storage` is undefined without its permission, and reading a
 * property of it throws. In a service worker's top-level body that unregisters
 * every listener below it, so the extension goes completely dead — no bridge, no
 * status, and a popup frozen on its initial markup with nothing in the manifest
 * looking wrong. That is exactly what shipped.
 *
 * So: derive what the source actually needs, and require the manifest to declare
 * it. APIs needing no permission (runtime, action, i18n) are not listed.
 */
const API_PERMISSIONS = {
  storage: 'storage',
  alarms: 'alarms',
  scripting: 'scripting',
  tabs: 'tabs',
  notifications: 'notifications',
  contextMenus: 'contextMenus',
  webRequest: 'webRequest',
  cookies: 'cookies',
  downloads: 'downloads',
  idle: 'idle',
  bookmarks: 'bookmarks',
  history: 'history',
};

function collectSourceFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectSourceFiles(full, found);
    else if (/\.(ts|tsx|js)$/.test(entry.name)) found.push(full);
  }
  return found;
}

const declared = new Set(manifest.permissions ?? []);
/** @type {Map<string, string>} permission -> first file that needs it */
const required = new Map();

for (const file of collectSourceFiles(join(repoRoot, 'apps/extension/src'))) {
  const source = readFileSync(file, 'utf8');
  for (const [api, permission] of Object.entries(API_PERMISSIONS)) {
    // Skip optional-chained access (chrome.storage?.), which is written
    // precisely because the caller tolerates the API being absent.
    const used = new RegExp(`chrome\\.${api}\\s*[.[]`).test(source);
    if (used && !required.has(permission)) {
      required.set(permission, file.slice(repoRoot.length + 1));
    }
  }
}

for (const [permission, file] of required) {
  if (!declared.has(permission)) {
    fail(
      `Missing "${permission}" permission.\n` +
        `  ${file} uses chrome.${permission}, which is undefined without it.\n` +
        `  Reading a property of an undefined API throws; in the service worker's\n` +
        `  top-level body that kills every listener and the extension goes dead.\n` +
        `  Fix: add it to permissions in wxt.config.ts and to EXPECTED_PERMISSIONS here.`,
    );
  }
}

// --- 5. Manifest basics ---------------------------------------------------

if (manifest.manifest_version !== 3) {
  fail(`Expected manifest_version 3, got ${manifest.manifest_version}`);
}
if (!manifest.action?.default_title) {
  fail('action.default_title is missing; the toolbar tooltip is a primary status surface.');
}

// --- Report ---------------------------------------------------------------

if (failures.length > 0) {
  console.error(`\nExtension manifest assertions failed (${failures.length}):\n`);
  for (const [i, f] of failures.entries()) console.error(`${i + 1}. ${f}\n`);
  process.exit(1);
}

console.log('Extension manifest OK');
console.log(`  id:               ${extensionIdFromKey(manifest.key)}`);
console.log(`  host_permissions: ${(manifest.host_permissions ?? []).length}`);
console.log(`  permissions:      ${actualPermissions.join(', ')}`);
