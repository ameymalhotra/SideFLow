const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');
const { DEFAULT_SHORTCUT } = require('./constants');

const PROVIDER_CATALOG = [
  { id: 'openai', label: 'OpenAI', needsKey: true },
  { id: 'anthropic', label: 'Anthropic', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter', needsKey: true },
  { id: 'gemini', label: 'Gemini', needsKey: true },
  { id: 'ollama', label: 'Ollama', needsKey: false },
  { id: 'custom', label: 'Custom', needsKey: false },
];

const DEFAULT_STATE = {
  providers: [],
  connectedModels: [],
  selectedModelId: null,
  conversations: [],
  sideflowChats: [],
  /** Per-conversation pointer to the active follow-up thread: { [conversationId]: sideflowChatId }. */
  activeSideflowChatByConversation: {},
  activeConversationId: null,
  /**
   * How the assistant thinks, as opposed to `preferences`, which is how the app
   * behaves. Kept separate so "export settings without my conversations" has a
   * clean boundary.
   */
  settings: {
    systemPrompt: { mode: 'default', custom: '' },
    temperature: 0.4,
    context: {
      maxScrapedMessages: 30,
      maxSideflowTurns: 20,
    },
  },
  preferences: {
    /** When false, the floating orb is hidden while collapsed; the shortcut still opens the panel. */
    showFloatingOrb: true,
    /** Set once the user finishes first-time setup so the checklist stops showing on the dashboard. */
    setupChecklistDismissed: false,
    /** Set after the one-time "SideFlow is running in the tray" notification. */
    trayHintShown: false,
    /** Global accelerator that shows/hides the overlay. */
    toggleShortcut: DEFAULT_SHORTCUT,
  },
  onboarding: {
    completed: false,
    completedAt: null,
    skipped: false,
  },
  extension: {
    connected: false,
    clients: 0,
    lastSeenAt: null,
    lastSite: null,
    lastConversationId: null,
    lastError: null,
  },
};

/**
 * Where state lives, and how secrets are encrypted.
 *
 * These are parameters rather than direct `app`/`safeStorage` calls so the store
 * can be exercised without an Electron runtime. Outside Electron,
 * `require('electron')` resolves to a shim that exports the path of the Electron
 * binary as a string, so `app` would be undefined and every call site would fail
 * at run time rather than at import.
 *
 * @typedef {{
 *   userDataDir: string,
 *   secureStorage: {
 *     isEncryptionAvailable: () => boolean,
 *     encryptString: (value: string) => Buffer,
 *     decryptString: (value: Buffer) => string,
 *   },
 * }} StoreEnvironment
 */

/**
 * Fill in whatever the caller did not provide. Resolved lazily and per-key so
 * that a fully-specified environment never touches `app` at all — outside
 * Electron there is no `app` to touch.
 *
 * @param {Partial<StoreEnvironment>} [environment]
 * @returns {StoreEnvironment}
 */
function resolveEnvironment(environment = {}) {
  return {
    userDataDir: environment.userDataDir ?? app.getPath('userData'),
    secureStorage: environment.secureStorage ?? safeStorage,
  };
}

const stateFile = (dir) => path.join(dir, 'desktop-state.json');
const secretsFile = (dir) => path.join(dir, 'desktop-secrets.bin');
const bridgeTokenFile = (dir) => path.join(dir, 'bridge-token.json');

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function readJSON(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

const SENSITIVE_SUFFIXES = ['secrets.bin', 'bridge-token.json'];

/** Trailing debounce for state writes. See `persist`. */
const PERSIST_DEBOUNCE_MS = 500;

/** Long enough for a detailed persona, short enough not to blow the context. */
const MAX_SYSTEM_PROMPT_CHARS = 8000;

/**
 * Coerce to a finite number inside [min, max], falling back when it is not one.
 *
 * null, undefined, booleans and '' are rejected rather than coerced: Number(null)
 * and Number('') are both 0, which is finite, so a missing value would otherwise
 * silently become a legitimate-looking zero.
 */
function clamp(value, min, max, fallback) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return fallback;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Write JSON atomically: serialize to a temp file in the same directory, then
 * rename over the target. Rename within a filesystem is atomic, so a crash or
 * power loss mid-write leaves either the old file or the new one — never a
 * truncated one.
 *
 * This matters because `readJSON` falls back to defaults on a parse error. A
 * torn write of desktop-state.json therefore did not degrade gracefully; it
 * silently discarded every conversation, model and provider the user had.
 *
 * `pretty` is off for the main state file, which can reach several MB of
 * scraped transcripts, and on for the small credential files that a human may
 * need to inspect.
 */
function writeJSON(filePath, value, { pretty = false } = {}) {
  const isSensitive = SENSITIVE_SUFFIXES.some((s) => filePath.endsWith(s));
  const mode = isSensitive ? 0o600 : 0o644;
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(value, null, pretty ? 2 : 0), {
      encoding: 'utf8',
      mode,
    });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('[SideFlow] writeJSON failed:', filePath, err);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Nothing to clean up.
    }
  }
}

/**
 * @param {string} [userDataDir]
 */
function getOrCreateBridgeToken(userDataDir = app.getPath('userData')) {
  const tokenPath = bridgeTokenFile(userDataDir);
  try {
    const stored = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
    if (typeof stored.token === 'string' && stored.token.length >= 32) {
      return stored.token;
    }
  } catch {}
  const token = crypto.randomBytes(32).toString('hex');
  writeJSON(tokenPath, { token, createdAt: Date.now() }, { pretty: true });
  return token;
}

function normalizeProvider(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.label !== 'string') return null;
  return {
    id: raw.id,
    label: raw.label,
    apiBaseUrl: typeof raw.apiBaseUrl === 'string' ? raw.apiBaseUrl : '',
    needsKey: Boolean(raw.needsKey),
    keyConfigured: Boolean(raw.keyConfigured),
    status:
      typeof raw.status === 'string'
        ? raw.status
        : raw.keyConfigured
          ? 'ready'
          : raw.needsKey
            ? 'needs_key'
            : 'ready',
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

function normalizeModel(raw) {
  if (
    !raw ||
    typeof raw.id !== 'string' ||
    typeof raw.label !== 'string' ||
    typeof raw.providerId !== 'string'
  ) {
    return null;
  }
  return {
    id: raw.id,
    label: raw.label,
    providerId: raw.providerId,
    providerLabel: typeof raw.providerLabel === 'string' ? raw.providerLabel : raw.providerId,
    modelId: typeof raw.modelId === 'string' ? raw.modelId : raw.id,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

function normalizeConversation(raw) {
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.messages)) return null;
  const messages = raw.messages
    .filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        typeof m.role === 'string' &&
        typeof m.content === 'string',
    )
    .map((m) => ({
      id: m.id,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
      isStreaming: Boolean(m.isStreaming),
    }));

  const lastMessage = messages[messages.length - 1];
  return {
    id: raw.id,
    site: typeof raw.site === 'string' ? raw.site : 'browser',
    url: typeof raw.url === 'string' ? raw.url : '',
    conversationId: typeof raw.conversationId === 'string' ? raw.conversationId : null,
    scrapedAt: Number.isFinite(raw.scrapedAt) ? raw.scrapedAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    scrapeQuality:
      raw.scrapeQuality === 'fallback' || raw.scrapeQuality === 'none'
        ? raw.scrapeQuality
        : 'primary',
    messageCount: Number.isFinite(raw.messageCount) ? raw.messageCount : messages.length,
    lastMessagePreview:
      typeof raw.lastMessagePreview === 'string'
        ? raw.lastMessagePreview
        : (lastMessage?.content.slice(0, 180) ?? 'No messages yet'),
    messages,
  };
}

function normalizeSideflowChat(raw) {
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.messages)) return null;
  const messages = raw.messages
    .filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        typeof m.role === 'string' &&
        typeof m.content === 'string',
    )
    .map((m) => ({
      id: m.id,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

  return {
    id: raw.id,
    sourceConversationId:
      typeof raw.sourceConversationId === 'string' ? raw.sourceConversationId : null,
    sourceLabel: typeof raw.sourceLabel === 'string' ? raw.sourceLabel : 'Unknown source',
    sourceSite: typeof raw.sourceSite === 'string' ? raw.sourceSite : 'browser',
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    title:
      typeof raw.title === 'string'
        ? raw.title
        : (messages[0]?.content.slice(0, 80) ?? 'SideFlow chat'),
    lastMessagePreview:
      typeof raw.lastMessagePreview === 'string'
        ? raw.lastMessagePreview
        : (messages[messages.length - 1]?.content.slice(0, 180) ?? 'No messages yet'),
    messages,
  };
}

function normalizeSideflowPointers(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [conversationId, chatId] of Object.entries(raw)) {
    // Keep pointers leniently — a chatId may reference a thread that hasn't been
    // materialized yet (a "pending" new chat that gets a record on first answer).
    if (typeof conversationId === 'string' && typeof chatId === 'string' && chatId) {
      out[conversationId] = chatId;
    }
  }
  return out;
}

function normalizeState(raw) {
  const state = cloneDefaultState();
  state.providers = Array.isArray(raw?.providers)
    ? raw.providers.map(normalizeProvider).filter(Boolean)
    : [];
  state.connectedModels = Array.isArray(raw?.connectedModels)
    ? raw.connectedModels.map(normalizeModel).filter(Boolean)
    : [];
  state.selectedModelId =
    typeof raw?.selectedModelId === 'string' &&
    state.connectedModels.some((m) => m.id === raw.selectedModelId)
      ? raw.selectedModelId
      : (state.connectedModels[0]?.id ?? null);
  state.conversations = Array.isArray(raw?.conversations)
    ? raw.conversations
        .map(normalizeConversation)
        .filter(Boolean)
        .sort((a, b) => b.updatedAt - a.updatedAt)
    : [];
  state.sideflowChats = Array.isArray(raw?.sideflowChats)
    ? raw.sideflowChats
        .map(normalizeSideflowChat)
        .filter(Boolean)
        .sort((a, b) => b.updatedAt - a.updatedAt)
    : [];
  state.activeSideflowChatByConversation = normalizeSideflowPointers(
    raw?.activeSideflowChatByConversation,
  );
  state.activeConversationId =
    typeof raw?.activeConversationId === 'string' &&
    state.conversations.some((c) => c.id === raw.activeConversationId)
      ? raw.activeConversationId
      : (state.conversations[0]?.id ?? null);
  state.onboarding = {
    completed: Boolean(raw?.onboarding?.completed),
    completedAt: Number.isFinite(raw?.onboarding?.completedAt) ? raw.onboarding.completedAt : null,
    skipped: Boolean(raw?.onboarding?.skipped),
  };
  state.extension = {
    connected: Boolean(raw?.extension?.connected),
    clients: Number.isFinite(raw?.extension?.clients) ? raw.extension.clients : 0,
    lastSeenAt: Number.isFinite(raw?.extension?.lastSeenAt) ? raw.extension.lastSeenAt : null,
    lastSite: typeof raw?.extension?.lastSite === 'string' ? raw.extension.lastSite : null,
    lastConversationId:
      typeof raw?.extension?.lastConversationId === 'string'
        ? raw.extension.lastConversationId
        : null,
    lastError: typeof raw?.extension?.lastError === 'string' ? raw.extension.lastError : null,
  };
  // Clamped here rather than in the setter: desktop-state.json is a plain file
  // the user can edit, and these values feed a paid API. A hand-written
  // temperature of 50 or a context window of 100000 messages should be corrected
  // on load, not just on the path that happens to go through the UI.
  const rawSettings = raw?.settings ?? {};
  const rawContext = rawSettings.context ?? {};
  state.settings = {
    systemPrompt: {
      mode: rawSettings.systemPrompt?.mode === 'custom' ? 'custom' : 'default',
      custom:
        typeof rawSettings.systemPrompt?.custom === 'string'
          ? rawSettings.systemPrompt.custom.slice(0, MAX_SYSTEM_PROMPT_CHARS)
          : '',
    },
    temperature: clamp(rawSettings.temperature, 0, 2, 0.4),
    context: {
      maxScrapedMessages: Math.round(clamp(rawContext.maxScrapedMessages, 5, 200, 30)),
      maxSideflowTurns: Math.round(clamp(rawContext.maxSideflowTurns, 1, 50, 20)),
    },
  };

  // Whitelist. Anything not listed here is dropped, which is what keeps a
  // hand-edited or downgraded state file from injecting unknown keys.
  // Adding a preference means editing this AND `setPreferences`.
  state.preferences = {
    showFloatingOrb:
      typeof raw?.preferences?.showFloatingOrb === 'boolean'
        ? raw.preferences.showFloatingOrb
        : true,
    setupChecklistDismissed: Boolean(raw?.preferences?.setupChecklistDismissed),
    trayHintShown: Boolean(raw?.preferences?.trayHintShown),
    toggleShortcut:
      typeof raw?.preferences?.toggleShortcut === 'string' && raw.preferences.toggleShortcut.trim()
        ? raw.preferences.toggleShortcut.trim()
        : DEFAULT_SHORTCUT,
  };
  return state;
}

function encryptString(secureStorage_, value) {
  if (!secureStorage_.isEncryptionAvailable()) {
    return null;
  }
  return secureStorage_.encryptString(value).toString('base64');
}

function decryptString(secureStorage_, value) {
  if (!value) return '';
  if (!secureStorage_.isEncryptionAvailable()) {
    return '';
  }
  return secureStorage_.decryptString(Buffer.from(value, 'base64'));
}

function providerLabelFor(providerId) {
  return PROVIDER_CATALOG.find((provider) => provider.id === providerId)?.label ?? providerId;
}

function threadsForConversation(state, conversationId) {
  return state.sideflowChats
    .filter((chat) => chat.sourceConversationId === conversationId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Resolve the active follow-up thread for a conversation.
 * - If a pointer is set: return the matching record, or `{ id, pending: true }`
 *   when the thread hasn't been materialized yet (new chat before its first answer).
 * - Otherwise fall back to the most-recent thread (keeps legacy 1:1 data working).
 * Returns `null` when the conversation has no threads and no pointer.
 */
function resolveActiveSideflowChat(state, conversationId) {
  if (typeof conversationId !== 'string' || !conversationId) return null;
  const pointerId = state.activeSideflowChatByConversation?.[conversationId] ?? null;
  if (pointerId) {
    const existing = state.sideflowChats.find((chat) => chat.id === pointerId);
    return existing ?? { id: pointerId, pending: true };
  }
  return threadsForConversation(state, conversationId)[0] ?? null;
}

/**
 * @param {Partial<StoreEnvironment>} [environment] - defaults to the real
 *   Electron user-data directory and OS keychain.
 */
function createDesktopStateStore(environment) {
  const { userDataDir, secureStorage: secureStore } = resolveEnvironment(environment);

  // Electron normally creates userData for us, but not on a first run with a
  // relocated path, and never for a caller that supplied its own directory.
  // Without this every write fails to a log line nobody reads.
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
  } catch (err) {
    console.error('[SideFlow] Could not create the user data directory:', userDataDir, err);
  }

  const statePath = stateFile(userDataDir);
  const secretsPath = secretsFile(userDataDir);

  const readSecrets = () => readJSON(secretsPath, {});
  const writeSecrets = (value) => writeJSON(secretsPath, value);

  let state = normalizeState(readJSON(statePath, cloneDefaultState()));

  /**
   * Persist state to disk, debounced.
   *
   * The write is a full serialization of every scraped conversation (up to 200
   * messages each), and it used to run synchronously on the main thread on
   * every extension ping — every 20 seconds — on every chat update while the
   * user types in their browser, and twice per assistant turn. That is enough
   * to stutter the UI during active scraping.
   *
   * Coalescing is safe because `state` is always read from memory; the file is
   * only the durable copy. `flushPersist` forces it out before quit.
   */
  let persistTimer = null;

  const writeStateNow = () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    writeJSON(statePath, state);
  };

  const persist = () => {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      writeJSON(statePath, state);
    }, PERSIST_DEBOUNCE_MS);
    // Don't let a pending write keep the process alive at exit.
    persistTimer.unref?.();
  };

  /** Synchronous flush, for `before-quit`. */
  const flushPersist = () => writeStateNow();

  const getState = () => state;

  const getPublicState = () => ({
    ...state,
    providerCatalog: PROVIDER_CATALOG,
  });

  const completeOnboarding = ({ skipped = false } = {}) => {
    state = normalizeState({
      ...state,
      onboarding: {
        completed: true,
        completedAt: Date.now(),
        skipped: Boolean(skipped),
      },
    });
    persist();
    return getPublicState();
  };

  /**
   * Persist a provider's API key, and optionally its base URL.
   *
   * Returns `{ state, result }` rather than bare state: saving can fail in a way
   * the user needs told about — specifically when the OS keychain is
   * unavailable, which is common on Linux without a running keyring daemon.
   * SideFlow refuses to fall back to storing a key in plaintext, so the caller
   * has to be able to say why the key did not stick.
   *
   * @param {{ providerId?: string, apiKey?: string, apiBaseUrl?: string }} payload
   */
  const saveApiKey = ({ providerId, apiKey, apiBaseUrl }) => {
    if (typeof providerId !== 'string' || typeof apiKey !== 'string') {
      return { state: getPublicState(), result: { ok: false, code: 'invalid_payload' } };
    }
    const catalogEntry = PROVIDER_CATALOG.find((provider) => provider.id === providerId);
    const existing = state.providers.find((provider) => provider.id === providerId);
    const trimmedApiKey = apiKey.trim();
    const encryptedApiKey =
      trimmedApiKey.length > 0 ? encryptString(secureStore, trimmedApiKey) : '';
    const secureStorageUnavailable = trimmedApiKey.length > 0 && encryptedApiKey == null;
    const now = Date.now();

    // Preserve the stored base URL when the caller does not supply one. This
    // used to default to '', so saving a key after configuring a custom
    // endpoint silently erased the endpoint.
    const nextBaseUrl =
      typeof apiBaseUrl === 'string' ? apiBaseUrl.trim() : (existing?.apiBaseUrl ?? '');

    const providers = state.providers.filter((provider) => provider.id !== providerId);
    providers.push({
      id: providerId,
      label: catalogEntry?.label ?? providerId,
      apiBaseUrl: nextBaseUrl,
      needsKey: catalogEntry?.needsKey ?? true,
      keyConfigured: !secureStorageUnavailable && trimmedApiKey.length > 0,
      status: secureStorageUnavailable
        ? 'secure_storage_unavailable'
        : trimmedApiKey.length > 0
          ? 'ready'
          : catalogEntry?.needsKey
            ? 'needs_key'
            : 'ready',
      updatedAt: now,
    });
    state = normalizeState({ ...state, providers });

    const secrets = readSecrets();
    if (secureStorageUnavailable) {
      delete secrets[providerId];
    } else if (trimmedApiKey.length > 0) {
      secrets[providerId] = encryptedApiKey;
    } else {
      delete secrets[providerId];
    }
    writeSecrets(secrets);
    persist();

    return {
      state: getPublicState(),
      result: secureStorageUnavailable
        ? {
            ok: false,
            code: 'secure_storage_unavailable',
            message:
              'Your OS keychain is unavailable, so the key was not saved. ' +
              'SideFlow will not store API keys in plaintext.',
          }
        : { ok: true, code: 'saved' },
    };
  };

  /**
   * Set a provider's base URL without touching its stored key.
   *
   * Needed because base URL used to be settable only as a side effect of saving
   * an API key, and both callers refused to submit an empty key. That made the
   * Custom provider unreachable (it has no default base URL) and made Ollama on
   * a non-default host unconfigurable — neither of them requires a key at all.
   *
   * @param {{ providerId?: string, apiBaseUrl?: string }} payload
   */
  const setProviderConfig = ({ providerId, apiBaseUrl }) => {
    if (typeof providerId !== 'string' || !providerId) return getPublicState();
    const catalogEntry = PROVIDER_CATALOG.find((provider) => provider.id === providerId);
    if (!catalogEntry) return getPublicState();

    const existing = state.providers.find((provider) => provider.id === providerId);
    const nextBaseUrl =
      typeof apiBaseUrl === 'string' ? apiBaseUrl.trim() : (existing?.apiBaseUrl ?? '');

    const providers = state.providers.filter((provider) => provider.id !== providerId);
    providers.push({
      ...(existing ?? {
        id: providerId,
        label: catalogEntry.label,
        needsKey: catalogEntry.needsKey,
        keyConfigured: false,
        status: catalogEntry.needsKey ? 'needs_key' : 'ready',
      }),
      apiBaseUrl: nextBaseUrl,
      updatedAt: Date.now(),
    });

    state = normalizeState({ ...state, providers });
    persist();
    return getPublicState();
  };

  const removeApiKey = ({ providerId }) => {
    if (typeof providerId !== 'string') return getPublicState();
    state = normalizeState({
      ...state,
      providers: state.providers.map((provider) =>
        provider.id === providerId
          ? {
              ...provider,
              keyConfigured: false,
              status: provider.needsKey ? 'needs_key' : 'ready',
              updatedAt: Date.now(),
            }
          : provider,
      ),
    });
    const secrets = readSecrets();
    delete secrets[providerId];
    writeSecrets(secrets);
    persist();
    return getPublicState();
  };

  const upsertModel = ({ providerId, label, modelId }) => {
    if (
      typeof providerId !== 'string' ||
      typeof label !== 'string' ||
      typeof modelId !== 'string'
    ) {
      return getPublicState();
    }
    const nextModel = {
      id: `${providerId}:${modelId}`,
      label: label.trim() || modelId,
      providerId,
      providerLabel: providerLabelFor(providerId),
      modelId,
      updatedAt: Date.now(),
    };
    state = normalizeState({
      ...state,
      connectedModels: [
        ...state.connectedModels.filter((model) => model.id !== nextModel.id),
        nextModel,
      ],
      selectedModelId: state.selectedModelId ?? nextModel.id,
    });
    persist();
    return getPublicState();
  };

  const removeModel = ({ id }) => {
    if (typeof id !== 'string') return getPublicState();
    state = normalizeState({
      ...state,
      connectedModels: state.connectedModels.filter((model) => model.id !== id),
      selectedModelId: state.selectedModelId === id ? null : state.selectedModelId,
    });
    persist();
    return getPublicState();
  };

  const setSelectedModel = ({ id }) => {
    if (typeof id !== 'string') return getPublicState();
    state = normalizeState({ ...state, selectedModelId: id });
    persist();
    return getPublicState();
  };

  const setActiveConversation = ({ id }) => {
    if (typeof id !== 'string') return getPublicState();
    state = normalizeState({ ...state, activeConversationId: id });
    persist();
    return getPublicState();
  };

  const deleteConversation = ({ id }) => {
    if (typeof id !== 'string') return getPublicState();
    const remainingConversations = state.conversations.filter(
      (conversation) => conversation.id !== id,
    );
    const remainingSideflowChats = state.sideflowChats.filter(
      (chat) => chat.sourceConversationId !== id,
    );
    const { [id]: _removedPointer, ...remainingPointers } = state.activeSideflowChatByConversation;
    state = normalizeState({
      ...state,
      conversations: remainingConversations,
      sideflowChats: remainingSideflowChats,
      activeSideflowChatByConversation: remainingPointers,
      activeConversationId:
        state.activeConversationId === id
          ? (remainingConversations[0]?.id ?? null)
          : state.activeConversationId,
    });
    persist();
    return getPublicState();
  };

  const setExtensionStatus = (patch) => {
    state = normalizeState({
      ...state,
      extension: {
        ...state.extension,
        ...patch,
      },
    });
    persist();
    return getPublicState();
  };

  /** Remove conversation(s) when the user leaves a synced tab (extension `site_left`). */
  const removeConversationForSiteLeave = ({ site, url }) => {
    if (typeof site !== 'string' || !site) return getPublicState();
    const remaining = state.conversations.filter((c) => {
      if (c.site !== site) return true;
      if (url && typeof url === 'string') {
        const composite = `${site}:${url}`;
        if (c.id === composite || c.url === url) return false;
        return true;
      }
      return false;
    });
    const keptIds = new Set(remaining.map((c) => c.id));
    const removedIds = new Set(
      state.conversations.filter((c) => !keptIds.has(c.id)).map((c) => c.id),
    );
    let nextActive = state.activeConversationId;
    if (nextActive && removedIds.has(nextActive)) {
      nextActive = remaining[0]?.id ?? null;
    }
    // Do NOT cascade-delete sideflowChats or their pointers here. `site_left`
    // fires on every tab reload, and the conversation id is deterministic
    // (`conversationId || site:url`), so re-detection recreates the same id and
    // the preserved follow-up threads re-link automatically. Explicit deletion
    // still cascades via deleteConversation / deleteSideflowChat.
    state = normalizeState({
      ...state,
      conversations: remaining,
      sideflowChats: state.sideflowChats,
      activeSideflowChatByConversation: state.activeSideflowChatByConversation,
      activeConversationId: nextActive,
    });
    persist();
    return getPublicState();
  };

  const upsertConversation = (context) => {
    if (!context || !Array.isArray(context.messages)) return getPublicState();
    const site = typeof context.site === 'string' ? context.site : 'browser';
    const conversationId =
      typeof context.conversationId === 'string' ? context.conversationId : null;
    const id =
      conversationId || `${site}:${typeof context.url === 'string' ? context.url : 'unknown'}`;
    const messages = context.messages
      .filter((m) => m && typeof m.id === 'string' && typeof m.content === 'string')
      .map((m) => ({
        id: m.id,
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
        isStreaming: Boolean(m.isStreaming),
      }));
    const conversation = {
      id,
      site,
      url: typeof context.url === 'string' ? context.url : '',
      conversationId,
      scrapedAt: Number.isFinite(context.scrapedAt) ? context.scrapedAt : Date.now(),
      updatedAt: Date.now(),
      // How much to trust this capture. 'fallback' means the site's markup moved
      // and we matched a secondary selector; the overlay tells the user so they
      // do not blame the model for an incomplete answer.
      scrapeQuality:
        context.scrapeQuality === 'fallback' || context.scrapeQuality === 'none'
          ? context.scrapeQuality
          : 'primary',
      messageCount: messages.length,
      lastMessagePreview: messages[messages.length - 1]?.content.slice(0, 180) ?? 'No messages yet',
      messages,
    };
    state = normalizeState({
      ...state,
      conversations: [
        conversation,
        ...state.conversations.filter((existing) => existing.id !== id),
      ],
      activeConversationId: id,
      extension: {
        ...state.extension,
        lastSeenAt: Date.now(),
        lastSite: site,
        lastConversationId: id,
        lastError: null,
      },
    });
    persist();
    return getPublicState();
  };

  const getApiKeyForProvider = (providerId) => {
    const secrets = readSecrets();
    return decryptString(secureStore, secrets[providerId] ?? '');
  };

  const replaceSideflowChats = (chats) => {
    if (!Array.isArray(chats)) return getPublicState();
    state = normalizeState({ ...state, sideflowChats: chats });
    persist();
    return getPublicState();
  };

  const getActiveSideflowChat = (conversationId) =>
    resolveActiveSideflowChat(state, conversationId);

  const getActiveSideflowChatId = (conversationId) =>
    resolveActiveSideflowChat(state, conversationId)?.id ?? null;

  /**
   * Start a fresh follow-up thread for a conversation, preserving existing ones.
   * @param {{ conversationId?: string }} [payload]
   */
  const startNewSideflowChat = ({ conversationId } = {}) => {
    if (typeof conversationId !== 'string' || !conversationId) return getPublicState();
    const chatId = `sideflow-${Date.now()}`;
    state = normalizeState({
      ...state,
      activeSideflowChatByConversation: {
        ...state.activeSideflowChatByConversation,
        [conversationId]: chatId,
      },
    });
    persist();
    // Surface the new id so the caller can hydrate to it immediately.
    return { ...getPublicState(), newSideflowChatId: chatId };
  };

  /**
   * Switch which existing follow-up thread is active for a conversation.
   * @param {{ conversationId?: string, chatId?: string }} [payload]
   */
  const setActiveSideflowChat = ({ conversationId, chatId } = {}) => {
    if (
      typeof conversationId !== 'string' ||
      !conversationId ||
      typeof chatId !== 'string' ||
      !chatId
    ) {
      return getPublicState();
    }
    state = normalizeState({
      ...state,
      activeSideflowChatByConversation: {
        ...state.activeSideflowChatByConversation,
        [conversationId]: chatId,
      },
    });
    persist();
    return getPublicState();
  };

  /**
   * Delete a single follow-up thread; repoint the conversation if it was active.
   * @param {{ chatId?: string }} [payload]
   */
  const deleteSideflowChat = ({ chatId } = {}) => {
    if (typeof chatId !== 'string' || !chatId) return getPublicState();
    const target = state.sideflowChats.find((chat) => chat.id === chatId);
    const remaining = state.sideflowChats.filter((chat) => chat.id !== chatId);
    const pointers = { ...state.activeSideflowChatByConversation };
    const conversationId = target?.sourceConversationId ?? null;
    if (conversationId && pointers[conversationId] === chatId) {
      const fallback = remaining
        .filter((chat) => chat.sourceConversationId === conversationId)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (fallback) {
        pointers[conversationId] = fallback.id;
      } else {
        delete pointers[conversationId];
      }
    }
    state = normalizeState({
      ...state,
      sideflowChats: remaining,
      activeSideflowChatByConversation: pointers,
    });
    persist();
    return getPublicState();
  };

  /**
   * Reset the follow-up thread for one synced conversation (the overlay "New chat" action).
   * @param {{ conversationId?: string }} [payload]
   */
  const clearSideflowChatForConversation = ({ conversationId } = {}) => {
    if (typeof conversationId !== 'string') return getPublicState();
    state = normalizeState({
      ...state,
      sideflowChats: state.sideflowChats.filter(
        (chat) => chat.sourceConversationId !== conversationId,
      ),
    });
    persist();
    return getPublicState();
  };

  /**
   * NOTE: a new preference has to be added in TWO places — here and in the
   * whitelist inside `normalizeState`. Adding it to only one silently drops
   * the value, either on write or on the next load.
   */
  const setPreferences = (patch) => {
    if (!patch || typeof patch !== 'object') return getPublicState();
    const next = { ...state.preferences };
    if (typeof patch.showFloatingOrb === 'boolean') {
      next.showFloatingOrb = patch.showFloatingOrb;
    }
    if (typeof patch.setupChecklistDismissed === 'boolean') {
      next.setupChecklistDismissed = patch.setupChecklistDismissed;
    }
    if (typeof patch.trayHintShown === 'boolean') {
      next.trayHintShown = patch.trayHintShown;
    }
    if (typeof patch.toggleShortcut === 'string') {
      next.toggleShortcut = patch.toggleShortcut.trim();
    }
    state = normalizeState({ ...state, preferences: next });
    persist();
    return getPublicState();
  };

  /**
   * Patch the assistant settings. Values are re-clamped by `normalizeState`, so
   * this only has to decide which keys are settable.
   */
  const setSettings = (patch) => {
    if (!patch || typeof patch !== 'object') return getPublicState();
    const next = {
      ...state.settings,
      context: { ...state.settings.context },
      systemPrompt: { ...state.settings.systemPrompt },
    };

    if (patch.systemPrompt && typeof patch.systemPrompt === 'object') {
      if (patch.systemPrompt.mode === 'default' || patch.systemPrompt.mode === 'custom') {
        next.systemPrompt.mode = patch.systemPrompt.mode;
      }
      if (typeof patch.systemPrompt.custom === 'string') {
        next.systemPrompt.custom = patch.systemPrompt.custom;
      }
    }
    if (patch.temperature !== undefined) next.temperature = patch.temperature;
    if (patch.context && typeof patch.context === 'object') {
      if (patch.context.maxScrapedMessages !== undefined) {
        next.context.maxScrapedMessages = patch.context.maxScrapedMessages;
      }
      if (patch.context.maxSideflowTurns !== undefined) {
        next.context.maxSideflowTurns = patch.context.maxSideflowTurns;
      }
    }

    state = normalizeState({ ...state, settings: next });
    persist();
    return getPublicState();
  };

  /**
   * A portable copy of everything except secrets.
   *
   * API keys are deliberately excluded and the exclusion is stated in the file,
   * so nobody attaches an export to a bug report assuming otherwise.
   *
   * @param {{ includeConversations?: boolean }} [options]
   */
  const exportData = ({ includeConversations = true } = {}) => ({
    sideflowExport: 1,
    exportedAt: Date.now(),
    note: 'API keys are intentionally not exported.',
    settings: state.settings,
    preferences: state.preferences,
    providers: state.providers.map((p) => ({
      id: p.id,
      label: p.label,
      apiBaseUrl: p.apiBaseUrl,
      needsKey: p.needsKey,
      keyConfigured: p.keyConfigured,
    })),
    connectedModels: state.connectedModels,
    selectedModelId: state.selectedModelId,
    conversations: includeConversations ? state.conversations : [],
    sideflowChats: includeConversations ? state.sideflowChats : [],
  });

  /** Wipe state and secrets. The caller is responsible for confirming first. */
  const clearAllData = () => {
    state = normalizeState(null);
    writeStateNow();
    try {
      fs.rmSync(secretsPath, { force: true });
    } catch (err) {
      console.error('[SideFlow] Could not remove stored secrets:', err);
    }
    return getPublicState();
  };

  /** Undo the one-way onboarding latch, so setup can be replayed. */
  const resetOnboarding = () => {
    state = normalizeState({
      ...state,
      onboarding: { completed: false, completedAt: null, skipped: false },
      preferences: { ...state.preferences, setupChecklistDismissed: false },
    });
    persist();
    return getPublicState();
  };

  return {
    getState,
    getPublicState,
    saveApiKey,
    removeApiKey,
    upsertModel,
    removeModel,
    setSelectedModel,
    setActiveConversation,
    deleteConversation,
    completeOnboarding,
    setExtensionStatus,
    upsertConversation,
    removeConversationForSiteLeave,
    getApiKeyForProvider,
    replaceSideflowChats,
    clearSideflowChatForConversation,
    getActiveSideflowChat,
    getActiveSideflowChatId,
    startNewSideflowChat,
    setActiveSideflowChat,
    deleteSideflowChat,
    setPreferences,
    setProviderConfig,
    setSettings,
    exportData,
    clearAllData,
    resetOnboarding,
    flushPersist,
  };
}

module.exports = {
  createDesktopStateStore,
  getOrCreateBridgeToken,
  normalizeState,
  DEFAULT_STATE,
  PROVIDER_CATALOG,
};
