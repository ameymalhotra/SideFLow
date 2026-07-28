/**
 * Fails if the packaged app.asar exceeds its budget.
 *
 * electron-builder packs everything in `dependencies` regardless of the `files`
 * globs. Renderer-only libraries therefore ship twice — once bundled into
 * dist/ by Vite, and again as raw node_modules inside the asar. That is how
 * this app reached 85 MB when its actual bundle is under 400 KB.
 *
 * The budget exists so that regression is loud rather than discovered a year
 * later. If a genuine new runtime dependency pushes past it, raise MAX_MB in
 * the same commit and say why.
 *
 * Usage: node scripts/check-asar-size.mjs
 */
import { readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Measured baseline is ~49 MB, almost all of it the LLM SDKs the main process
 * requires at runtime: openai, @anthropic-ai/sdk, @langchain/core and zod.
 * That is irreducible without dropping providers.
 *
 * The budget exists to catch the regression that actually happened: renderer-only
 * packages (lucide-react alone was 43 MB) sitting in `dependencies`, where
 * electron-builder packs them even though Vite has already bundled them into
 * dist/. That took the asar to 85 MB.
 *
 * Raise this only alongside a genuine new runtime dependency, and say why.
 */
const MAX_MB = 55;

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const releaseDir = join(repoRoot, 'apps/desktop-overlay/release');

/** Recursively collect every app.asar under the release output. */
function findAsars(dir) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findAsars(full));
    else if (entry.name === 'app.asar') found.push(full);
  }
  return found;
}

const asars = findAsars(releaseDir);

if (asars.length === 0) {
  console.error(`No app.asar found under ${releaseDir}.`);
  console.error('Run the packaging step first.');
  process.exit(1);
}

let failed = false;
for (const asar of asars) {
  const mb = statSync(asar).size / 1024 / 1024;
  const rel = asar.slice(repoRoot.length + 1);
  if (mb > MAX_MB) {
    console.error(`FAIL ${rel}: ${mb.toFixed(1)} MB exceeds the ${MAX_MB} MB budget`);
    console.error(
      '     Most likely a renderer-only package landed in "dependencies". ' +
        'Vite already bundles those into dist/; they belong in devDependencies.',
    );
    failed = true;
  } else {
    console.log(`OK   ${rel}: ${mb.toFixed(1)} MB (budget ${MAX_MB} MB)`);
  }
}

process.exit(failed ? 1 : 0);
