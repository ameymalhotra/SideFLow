import { describe, expect, it, vi } from 'vitest';

// desktop-state.js requires `electron` at module load for app.getPath and
// safeStorage. Stub it so the pure normalization logic can be exercised in Node.
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/sideflow-test' },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  },
}));

const { normalizeState, DEFAULT_STATE, PROVIDER_CATALOG } = await import(
  '../../electron/desktop-state.js'
);

/**
 * normalizeState runs on every read of desktop-state.json, which is a plain
 * file on disk that the user can edit and that survives across versions. It is
 * the only thing standing between hand-edited or downgraded JSON and the rest
 * of the app, so the hostile inputs matter as much as the happy path.
 */
describe('normalizeState', () => {
  describe('degenerate input', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['a string', 'nonsense'],
      ['a number', 7],
      ['an array', []],
      ['an empty object', {}],
    ])('returns a complete default state for %s', (_label, input) => {
      const state = normalizeState(input);
      expect(Object.keys(state).sort()).toEqual(Object.keys(DEFAULT_STATE).sort());
      expect(state.providers).toEqual([]);
      expect(state.conversations).toEqual([]);
      expect(state.selectedModelId).toBeNull();
    });

    it('never returns the DEFAULT_STATE object itself, so callers cannot mutate the default', () => {
      const a = normalizeState(undefined);
      const b = normalizeState(undefined);
      a.providers.push({ id: 'poison' });
      expect(b.providers).toEqual([]);
      expect(DEFAULT_STATE.providers).toEqual([]);
    });
  });

  describe('collections', () => {
    it('drops entries missing required fields rather than passing them through', () => {
      const state = normalizeState({
        connectedModels: [
          { id: 'a', label: 'A', providerId: 'openai' },
          { id: 'b' }, // no label or providerId
          null,
          'garbage',
          { label: 'no id', providerId: 'openai' },
        ],
      });
      expect(state.connectedModels).toHaveLength(1);
      expect(state.connectedModels[0].id).toBe('a');
    });

    it('coerces an unknown message role to user', () => {
      const state = normalizeState({
        conversations: [
          {
            id: 'c1',
            messages: [
              { id: 'm1', role: 'system', content: 'x' },
              { id: 'm2', role: 'assistant', content: 'y' },
            ],
          },
        ],
      });
      expect(state.conversations[0].messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    });

    it('sorts conversations newest first', () => {
      const state = normalizeState({
        conversations: [
          { id: 'old', messages: [], updatedAt: 1000 },
          { id: 'new', messages: [], updatedAt: 3000 },
          { id: 'mid', messages: [], updatedAt: 2000 },
        ],
      });
      expect(state.conversations.map((c) => c.id)).toEqual(['new', 'mid', 'old']);
    });
  });

  describe('dangling references', () => {
    it('clears selectedModelId when it names a model that no longer exists', () => {
      const state = normalizeState({
        connectedModels: [{ id: 'real', label: 'Real', providerId: 'openai' }],
        selectedModelId: 'deleted-model',
      });
      // Falls back to the first available model rather than a dead pointer.
      expect(state.selectedModelId).toBe('real');
    });

    it('nulls selectedModelId when there are no models at all', () => {
      expect(normalizeState({ selectedModelId: 'ghost' }).selectedModelId).toBeNull();
    });

    it('clears activeConversationId when it names a conversation that is gone', () => {
      const state = normalizeState({
        conversations: [{ id: 'c1', messages: [] }],
        activeConversationId: 'deleted',
      });
      expect(state.activeConversationId).toBe('c1');
    });
  });

  describe('preferences', () => {
    it('defaults showFloatingOrb to true when absent', () => {
      expect(normalizeState({}).preferences.showFloatingOrb).toBe(true);
    });

    it('preserves an explicit false', () => {
      expect(
        normalizeState({ preferences: { showFloatingOrb: false } }).preferences.showFloatingOrb,
      ).toBe(false);
    });

    it('ignores a non-boolean rather than treating it as truthy', () => {
      expect(
        normalizeState({ preferences: { showFloatingOrb: 'no' } }).preferences.showFloatingOrb,
      ).toBe(true);
    });

    it('drops unknown preference keys, which is what makes the whitelist load-bearing', () => {
      const state = normalizeState({ preferences: { madeUpSetting: true } });
      expect(state.preferences).not.toHaveProperty('madeUpSetting');
    });
  });

  it('never carries a secret through, whatever the input claims', () => {
    const state = normalizeState({
      providers: [
        { id: 'openai', label: 'OpenAI', apiKey: 'sk-leaked', keyConfigured: true, needsKey: true },
      ],
    });
    expect(state.providers[0]).not.toHaveProperty('apiKey');
    expect(JSON.stringify(state)).not.toContain('sk-leaked');
  });
});

describe('PROVIDER_CATALOG', () => {
  it('has unique ids', () => {
    const ids = PROVIDER_CATALOG.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks exactly the local/self-hosted providers as not needing a key', () => {
    const noKey = PROVIDER_CATALOG.filter((p) => !p.needsKey)
      .map((p) => p.id)
      .sort();
    expect(noKey).toEqual(['custom', 'ollama']);
  });
});
