import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createDesktopStateStore } from '../../electron/desktop-state.js';

const root = mkdtempSync(join(tmpdir(), 'sideflow-provider-test-'));
let counter = 0;

afterAll(() => rmSync(root, { recursive: true, force: true }));

/**
 * A store over its own empty directory, with a fake keychain.
 *
 * The store takes both as parameters rather than reaching for Electron
 * directly, which is what makes it testable in plain Node at all.
 */
function freshStore({ encryptionAvailable = true } = {}) {
  const userDataDir = join(root, `case-${counter++}`);
  const make = () =>
    createDesktopStateStore({
      userDataDir,
      secureStorage: {
        isEncryptionAvailable: () => encryptionAvailable,
        // Not real encryption — a reversible transform is enough to assert the
        // value round-trips and never appears in public state.
        encryptString: (value) => Buffer.from(value, 'utf8'),
        decryptString: (buffer) => Buffer.from(buffer).toString('utf8'),
      },
    });
  const store = make();
  /** Reopen the same directory, to assert what actually survives to disk. */
  store.reopen = make;
  return store;
}

const providerFor = (state, id) => state.providers.find((p) => p.id === id);

describe('saveApiKey', () => {
  it('stores a key and reports success', () => {
    const store = freshStore();
    const { state, result } = store.saveApiKey({ providerId: 'openai', apiKey: 'sk-test-123' });

    expect(result).toEqual({ ok: true, code: 'saved' });
    expect(providerFor(state, 'openai')).toMatchObject({ keyConfigured: true, status: 'ready' });
    expect(store.getApiKeyForProvider('openai')).toBe('sk-test-123');
  });

  it('never exposes the key through public state', () => {
    const store = freshStore();
    const { state } = store.saveApiKey({ providerId: 'openai', apiKey: 'sk-secret-value' });
    expect(JSON.stringify(state)).not.toContain('sk-secret-value');
  });

  // Regression: apiBaseUrl defaulted to '' and was written unconditionally, so
  // saving a key after configuring a custom endpoint silently erased it.
  it('preserves a stored base URL when none is supplied', () => {
    const store = freshStore();
    store.setProviderConfig({ providerId: 'custom', apiBaseUrl: 'https://llm.example.com/v1' });

    const { state } = store.saveApiKey({ providerId: 'custom', apiKey: 'sk-abc' });

    expect(providerFor(state, 'custom').apiBaseUrl).toBe('https://llm.example.com/v1');
  });

  it('updates the base URL when one is supplied', () => {
    const store = freshStore();
    store.setProviderConfig({ providerId: 'custom', apiBaseUrl: 'https://old.example.com/v1' });

    const { state } = store.saveApiKey({
      providerId: 'custom',
      apiKey: 'sk-abc',
      apiBaseUrl: 'https://new.example.com/v1',
    });

    expect(providerFor(state, 'custom').apiBaseUrl).toBe('https://new.example.com/v1');
  });

  it('allows clearing the base URL explicitly', () => {
    const store = freshStore();
    store.setProviderConfig({ providerId: 'custom', apiBaseUrl: 'https://old.example.com/v1' });

    const { state } = store.saveApiKey({ providerId: 'custom', apiKey: 'sk', apiBaseUrl: '' });

    expect(providerFor(state, 'custom').apiBaseUrl).toBe('');
  });

  describe('when the OS keychain is unavailable', () => {
    it('reports the failure instead of silently doing nothing', () => {
      const store = freshStore({ encryptionAvailable: false });
      const { state, result } = store.saveApiKey({ providerId: 'openai', apiKey: 'sk-test' });

      expect(result.ok).toBe(false);
      expect(result.code).toBe('secure_storage_unavailable');
      expect(result.message).toMatch(/keychain/i);
      expect(providerFor(state, 'openai').status).toBe('secure_storage_unavailable');
    });

    it('does not store the key anywhere', () => {
      const store = freshStore({ encryptionAvailable: false });
      store.saveApiKey({ providerId: 'openai', apiKey: 'sk-plaintext-leak' });
      expect(store.getApiKeyForProvider('openai')).toBeFalsy();
    });
  });
});

/**
 * setProviderConfig exists because base URL used to be settable only as a side
 * effect of saving an API key, and both UI call sites refused to submit an
 * empty key. That made Custom (which has no default base URL) unusable and
 * Ollama-on-another-port unconfigurable — neither needs a key at all.
 */
describe('setProviderConfig', () => {
  it('sets a base URL for a provider that needs no key', () => {
    const store = freshStore();
    const state = store.setProviderConfig({
      providerId: 'ollama',
      apiBaseUrl: 'http://127.0.0.1:12345/v1',
    });

    expect(providerFor(state, 'ollama')).toMatchObject({
      apiBaseUrl: 'http://127.0.0.1:12345/v1',
      needsKey: false,
      status: 'ready',
    });
  });

  it('leaves an existing key untouched', () => {
    const store = freshStore();
    store.saveApiKey({ providerId: 'openai', apiKey: 'sk-keep-me' });

    store.setProviderConfig({ providerId: 'openai', apiBaseUrl: 'https://proxy.example.com/v1' });

    expect(store.getApiKeyForProvider('openai')).toBe('sk-keep-me');
    expect(providerFor(store.getPublicState(), 'openai').keyConfigured).toBe(true);
  });

  it('trims whitespace', () => {
    const store = freshStore();
    const state = store.setProviderConfig({
      providerId: 'custom',
      apiBaseUrl: '  https://x.example.com/v1  ',
    });
    expect(providerFor(state, 'custom').apiBaseUrl).toBe('https://x.example.com/v1');
  });

  it('ignores a provider that is not in the catalog', () => {
    const store = freshStore();
    const state = store.setProviderConfig({
      providerId: 'not-a-provider',
      apiBaseUrl: 'https://x',
    });
    expect(providerFor(state, 'not-a-provider')).toBeUndefined();
  });

  it('survives a reload from disk', () => {
    const store = freshStore();
    store.setProviderConfig({ providerId: 'custom', apiBaseUrl: 'https://persisted.example/v1' });
    store.flushPersist();

    const reloaded = store.reopen();
    expect(providerFor(reloaded.getPublicState(), 'custom').apiBaseUrl).toBe(
      'https://persisted.example/v1',
    );
  });
});

describe('preferences', () => {
  it('round-trips the toggle shortcut through disk', () => {
    const store = freshStore();
    store.setPreferences({ toggleShortcut: 'CommandOrControl+Alt+K' });
    store.flushPersist();

    const reloaded = store.reopen();
    expect(reloaded.getState().preferences.toggleShortcut).toBe('CommandOrControl+Alt+K');
  });

  it('falls back to the default shortcut when the stored value is blank', () => {
    const store = freshStore();
    store.setPreferences({ toggleShortcut: '   ' });
    // Not Ctrl+Q: that is the conventional Quit accelerator on Windows/Linux.
    expect(store.getState().preferences.toggleShortcut).toBe('CommandOrControl+Shift+Space');
  });
});
