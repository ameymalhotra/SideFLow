import ManagerApp from '../ManagerApp';

/**
 * The manager window against a stubbed backend. Reached at
 * `?view=manager-states&case=<name>`.
 *
 * A proof sheet, not a screen. It stubs `window.electronAPI` before rendering
 * the real ManagerApp, so what appears is the shipping component tree rather
 * than a mock of it — including onboarding, which is otherwise only reachable
 * on a machine that has never been set up.
 */

type Case = 'configured' | 'uncred' | 'onboarding';

const PROVIDER_CATALOG = [
  { id: 'anthropic', label: 'Anthropic', needsKey: true },
  { id: 'openai', label: 'OpenAI', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter', needsKey: true },
  { id: 'gemini', label: 'Gemini', needsKey: true },
  { id: 'ollama', label: 'Ollama (local)', needsKey: false },
  { id: 'custom', label: 'Custom', needsKey: false },
];

function makeState(kind: Case): DesktopState {
  const configured = kind === 'configured';

  return {
    onboarding: { completed: kind !== 'onboarding', skipped: false },
    extension: {
      connected: configured,
      clients: configured ? 1 : 0,
      lastSite: configured ? 'chatgpt' : null,
      lastSeenAt: configured ? Date.now() - 12_000 : null,
      lastError: configured ? null : 'No client has connected yet.',
    },
    providerCatalog: PROVIDER_CATALOG,
    providers: configured
      ? [
          { id: 'anthropic', keyConfigured: true, status: 'ok', apiBaseUrl: '' },
          { id: 'openai', keyConfigured: true, status: 'ok', apiBaseUrl: '' },
          { id: 'openrouter', keyConfigured: true, status: 'ok', apiBaseUrl: '' },
          {
            id: 'custom',
            keyConfigured: false,
            status: 'ok',
            apiBaseUrl: 'https://llm.internal/v1',
          },
        ]
      : [],
    connectedModels: configured
      ? [
          {
            id: 'anthropic:claude-sonnet-4.6',
            label: 'claude-sonnet-4.6',
            providerId: 'anthropic',
            providerLabel: 'Anthropic',
            modelId: 'claude-sonnet-4.6',
          },
          {
            id: 'openai:gpt-5.2-codex',
            label: 'gpt-5.2-codex',
            providerId: 'openai',
            providerLabel: 'OpenAI',
            modelId: 'gpt-5.2-codex',
          },
        ]
      : [],
    selectedModelId: configured ? 'anthropic:claude-sonnet-4.6' : null,
    conversations: configured
      ? [
          {
            id: 'c1',
            site: 'chatgpt',
            url: 'https://chatgpt.com/c/abc',
            lastMessagePreview: 'Which of the three retry strategies does it recommend?',
            messageCount: 41,
            updatedAt: Date.now() - 120_000,
            messages: [],
          },
        ]
      : [],
    sideflowChats: configured
      ? [
          {
            id: 's1',
            title: 'Retries',
            sourceSite: 'chatgpt',
            sourceLabel: 'ChatGPT — Rust async patterns',
            lastMessagePreview: 'Exponential with full jitter.',
            updatedAt: Date.now() - 60_000,
            messages: [],
          },
        ]
      : [],
    activeConversationId: configured ? 'c1' : null,
    activeSideflowChatByConversation: {},
    preferences: {
      showFloatingOrb: true,
      toggleShortcut: 'CommandOrControl+Shift+Space',
      setupChecklistDismissed: configured,
    },
    settings: {
      systemPrompt: { mode: 'default', custom: '' },
      temperature: 0.7,
      context: { maxScrapedMessages: 40, maxSideflowTurns: 12 },
    },
    runtime: {
      shortcut: { accelerator: 'CommandOrControl+Shift+Space', registered: true },
      secureStorage: { available: true, backend: 'keychain' },
      nativeMessaging: { ok: true, errors: [] },
    },
  } as unknown as DesktopState;
}

export default function ManagerStatesGallery() {
  const params = new URLSearchParams(window.location.search);
  const kind = (params.get('case') as Case) ?? 'configured';
  const state = makeState(kind);

  // Stub the bridge so the real component tree renders without a main process.
  // Every mutating call resolves to the same state, which is enough to paint.
  (window as unknown as { electronAPI: unknown }).electronAPI = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === 'getDesktopState') return () => Promise.resolve(state);
        if (prop === 'onDesktopState') return () => () => {};
        if (prop === 'onModelsState') return () => () => {};
        return () => Promise.resolve(state);
      },
    },
  );

  return <ManagerApp />;
}
