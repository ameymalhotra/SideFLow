import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const desktopRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(readFileSync(join(desktopRoot, 'package.json'), 'utf8'));

/**
 * electron-builder validates its config against a strict schema and refuses to
 * run on an unknown key. That failure only ever surfaces during an actual
 * package build, which is manual-only and therefore not covered by PR CI — so a
 * bad key can sit in the repo looking harmless until someone tries to cut a
 * release.
 *
 * This happened: a `//signing` key was added to carry an explanatory comment,
 * and broke `npm run dist:mac` outright. package.json is JSON, not JSONC.
 */
describe('electron-builder config', () => {
  const walk = (value, path = 'build') => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return Object.entries(value).flatMap(([key, child]) => [
      { key, path: `${path}.${key}` },
      ...walk(child, `${path}.${key}`),
    ]);
  };

  const entries = walk(pkg.build);

  it('has no comment-style keys, which electron-builder rejects', () => {
    const comments = entries.filter(({ key }) => key.startsWith('//') || key.startsWith('#'));
    expect(
      comments.map((c) => c.path),
      'package.json is JSON, not JSONC — put the explanation in a doc or workflow',
    ).toEqual([]);
  });

  it('unpacks the native host from the asar', () => {
    // The host has to be a real file on disk: Chrome spawns it by absolute path
    // through ELECTRON_RUN_AS_NODE, and cannot read inside an asar.
    expect(pkg.build.asarUnpack).toContain('electron/**');
  });

  it('ships ws unpacked, since the native host requires it at runtime', () => {
    expect(pkg.build.asarUnpack.some((p) => p.includes('ws'))).toBe(true);
  });

  it('keeps the electronVersion pin in step with the installed devDependency', () => {
    // These drift silently and produce a package built against a different
    // runtime than the one that was tested.
    const declared = pkg.devDependencies.electron.replace(/^[^\d]*/, '');
    expect(pkg.build.electronVersion).toBe(declared);
  });

  it('registers the sideflow:// protocol the extension popup opens', () => {
    const schemes = (pkg.build.protocols ?? []).flatMap((p) => p.schemes ?? []);
    expect(schemes).toContain('sideflow');
  });

  it('targets a dmg on macOS', () => {
    expect(pkg.build.mac.target).toContain('dmg');
  });
});
