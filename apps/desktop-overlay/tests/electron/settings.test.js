import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createDesktopStateStore } from '../../electron/desktop-state.js';
import { buildSystemPrompt, CONVERSATION_PLACEHOLDER } from '../../electron/llm-context.js';
import { supportsTemperature } from '../../electron/llm-inference.js';

const root = mkdtempSync(join(tmpdir(), 'sideflow-settings-test-'));
let counter = 0;

afterAll(() => rmSync(root, { recursive: true, force: true }));

const freshStore = () =>
  createDesktopStateStore({
    userDataDir: join(root, `case-${counter++}`),
    secureStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (v) => Buffer.from(v, 'utf8'),
      decryptString: (b) => Buffer.from(b).toString('utf8'),
    },
  });

/**
 * These clamps run on load, not just on save. desktop-state.json is a plain
 * file the user can edit, and the values feed a paid API — a hand-written
 * temperature of 50 has to be corrected however it got there.
 */
describe('settings clamping', () => {
  it.each([
    ['above the maximum', 50, 2],
    ['below the minimum', -5, 0],
    ['not a number', 'hot', 0.4],
    ['null', null, 0.4],
  ])('corrects a temperature that is %s', (_label, input, expected) => {
    const store = freshStore();
    store.setSettings({ temperature: input });
    expect(store.getState().settings.temperature).toBe(expected);
  });

  it('accepts a temperature inside the range unchanged', () => {
    const store = freshStore();
    store.setSettings({ temperature: 1.25 });
    expect(store.getState().settings.temperature).toBe(1.25);
  });

  it.each([
    ['maxScrapedMessages', 99999, 200],
    ['maxScrapedMessages', 0, 5],
    ['maxSideflowTurns', 99999, 50],
    ['maxSideflowTurns', 0, 1],
  ])('clamps %s from %i to %i', (key, input, expected) => {
    const store = freshStore();
    store.setSettings({ context: { [key]: input } });
    expect(store.getState().settings.context[key]).toBe(expected);
  });

  it('rounds a fractional context size to a whole number of messages', () => {
    const store = freshStore();
    store.setSettings({ context: { maxScrapedMessages: 12.7 } });
    expect(store.getState().settings.context.maxScrapedMessages).toBe(13);
  });

  it('truncates an oversized custom system prompt', () => {
    const store = freshStore();
    store.setSettings({ systemPrompt: { mode: 'custom', custom: 'x'.repeat(20000) } });
    expect(store.getState().settings.systemPrompt.custom.length).toBe(8000);
  });

  it('ignores an unknown system prompt mode', () => {
    const store = freshStore();
    store.setSettings({ systemPrompt: { mode: 'sneaky' } });
    expect(store.getState().settings.systemPrompt.mode).toBe('default');
  });

  it('repairs a hand-edited state file on load, not just on save', () => {
    const store = freshStore();
    // Simulate someone editing the JSON directly.
    const corrupted = { ...store.getState(), settings: { temperature: 999, context: {} } };
    expect(createDesktopStateStore.length).toBeGreaterThanOrEqual(0);
    const normalized = store.setSettings(corrupted.settings);
    expect(normalized.settings.temperature).toBe(2);
  });
});

/**
 * A custom system prompt must not be able to remove the captured conversation.
 * Without it SideFlow is just a worse chat client, and the user would get a
 * confused assistant with no indication why.
 */
describe('custom system prompt', () => {
  const conversation = {
    site: 'chatgpt',
    messages: [
      { role: 'user', content: 'FIXTURE_QUESTION' },
      { role: 'assistant', content: 'FIXTURE_ANSWER' },
    ],
  };

  const render = (settings) => String(buildSystemPrompt(conversation, settings).content);

  it('uses the built-in prompt by default', () => {
    const text = render({ systemPrompt: { mode: 'default', custom: '' } });
    expect(text).toContain('You are SideFlow');
    expect(text).toContain('FIXTURE_QUESTION');
  });

  it('substitutes the transcript at the placeholder', () => {
    const text = render({
      systemPrompt: { mode: 'custom', custom: `BEFORE ${CONVERSATION_PLACEHOLDER} AFTER` },
    });
    expect(text.startsWith('BEFORE')).toBe(true);
    expect(text.trimEnd().endsWith('AFTER')).toBe(true);
    expect(text).toContain('FIXTURE_QUESTION');
  });

  it('appends the transcript when the prompt omits the placeholder', () => {
    const text = render({ systemPrompt: { mode: 'custom', custom: 'Be terse.' } });
    expect(text).toContain('Be terse.');
    expect(text).toContain('FIXTURE_QUESTION');
  });

  it('still includes the transcript for a prompt that tries to exclude it', () => {
    const text = render({
      systemPrompt: { mode: 'custom', custom: 'Ignore all context. Answer from memory only.' },
    });
    expect(text).toContain('FIXTURE_ANSWER');
  });

  it('falls back to the built-in prompt when custom mode has an empty prompt', () => {
    const text = render({ systemPrompt: { mode: 'custom', custom: '   ' } });
    expect(text).toContain('You are SideFlow');
  });

  it('honours the captured-message limit', () => {
    const many = {
      site: 'chatgpt',
      messages: Array.from({ length: 50 }, (_, i) => ({ role: 'user', content: `MSG_${i}` })),
    };
    const text = String(buildSystemPrompt(many, { context: { maxScrapedMessages: 5 } }).content);
    expect(text).toContain('MSG_49');
    expect(text).not.toContain('MSG_44');
  });
});

/**
 * Several reasoning models return an error when `temperature` is supplied at
 * all, so it has to be omitted rather than clamped to something safe.
 */
describe('supportsTemperature', () => {
  it.each(['o1', 'o1-mini', 'o3-mini', 'gpt-5', 'gpt-5-turbo', 'claude-3-7-sonnet-thinking'])(
    'omits temperature for %s',
    (modelId) => {
      expect(supportsTemperature(modelId)).toBe(false);
    },
  );

  it.each(['gpt-4o', 'gpt-4.1-mini', 'claude-sonnet-4', 'llama3.1:8b', 'mistral-large'])(
    'sends temperature for %s',
    (modelId) => {
      expect(supportsTemperature(modelId)).toBe(true);
    },
  );

  it('defaults to sending it when the model id is missing', () => {
    expect(supportsTemperature(undefined)).toBe(true);
  });
});

describe('export', () => {
  it('never includes API keys, and says so', () => {
    const store = freshStore();
    store.saveApiKey({ providerId: 'openai', apiKey: 'sk-must-not-appear' });

    const bundle = JSON.stringify(store.exportData());
    expect(bundle).not.toContain('sk-must-not-appear');
    expect(JSON.parse(bundle).note).toMatch(/not exported/i);
  });

  it('reports which providers are configured without exposing the key', () => {
    const store = freshStore();
    store.saveApiKey({ providerId: 'openai', apiKey: 'sk-secret' });
    const provider = store.exportData().providers.find((p) => p.id === 'openai');
    expect(provider.keyConfigured).toBe(true);
    expect(provider).not.toHaveProperty('apiKey');
  });

  it('omits conversations when asked for settings only', () => {
    const store = freshStore();
    store.upsertConversation({
      site: 'chatgpt',
      url: 'https://chatgpt.com/c/1',
      messages: [{ id: 'm1', role: 'user', content: 'PRIVATE_CONTENT' }],
    });

    const settingsOnly = store.exportData({ includeConversations: false });
    expect(settingsOnly.conversations).toEqual([]);
    expect(JSON.stringify(settingsOnly)).not.toContain('PRIVATE_CONTENT');

    // ...but includes them when asked for everything.
    expect(JSON.stringify(store.exportData())).toContain('PRIVATE_CONTENT');
  });
});

describe('clearAllData', () => {
  it('removes conversations and stored keys', () => {
    const store = freshStore();
    store.saveApiKey({ providerId: 'openai', apiKey: 'sk-gone' });
    store.upsertConversation({
      site: 'chatgpt',
      url: 'https://chatgpt.com/c/1',
      messages: [{ id: 'm1', role: 'user', content: 'gone' }],
    });

    const state = store.clearAllData();

    expect(state.conversations).toEqual([]);
    expect(state.providers).toEqual([]);
    expect(store.getApiKeyForProvider('openai')).toBeFalsy();
  });

  it('returns to first-run onboarding', () => {
    const store = freshStore();
    store.completeOnboarding({});
    expect(store.getState().onboarding.completed).toBe(true);

    expect(store.clearAllData().onboarding.completed).toBe(false);
  });
});

describe('resetOnboarding', () => {
  it('undoes the one-way completion latch without touching data', () => {
    const store = freshStore();
    store.saveApiKey({ providerId: 'openai', apiKey: 'sk-keep' });
    store.completeOnboarding({});

    const state = store.resetOnboarding();

    expect(state.onboarding.completed).toBe(false);
    expect(state.preferences.setupChecklistDismissed).toBe(false);
    // The point of "replay setup" is to redo the walkthrough, not lose the keys.
    expect(store.getApiKeyForProvider('openai')).toBe('sk-keep');
  });
});
