/// <reference types="vite/client" />

interface ConnectedModel {
  id: string;
  label: string;
  providerId?: string;
  providerLabel?: string;
  modelId?: string;
}

interface ModelsState {
  models: ConnectedModel[];
  selectedId: string | null;
}

interface ProviderCatalogEntry {
  id: string;
  label: string;
  needsKey: boolean;
}

interface ProviderState {
  id: string;
  label: string;
  apiBaseUrl: string;
  needsKey: boolean;
  keyConfigured: boolean;
  status: string;
  updatedAt: number;
}

/** See ScrapeQuality in the extension's scrapers/types.ts. */
type ScrapeQuality = 'primary' | 'fallback' | 'none';

interface CapturedConversation {
  id: string;
  site: string;
  url: string;
  conversationId: string | null;
  scrapedAt: number;
  updatedAt: number;
  /** How much to trust this capture; 'fallback'/'none' means the site changed. */
  scrapeQuality: ScrapeQuality;
  messageCount: number;
  lastMessagePreview: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    isStreaming?: boolean;
  }>;
}

interface SideflowChat {
  id: string;
  sourceConversationId: string | null;
  sourceLabel: string;
  sourceSite: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  lastMessagePreview: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
  }>;
}

interface OverlayContextPayload {
  /** Quality of the active conversation's capture. */
  scrapeQuality?: ScrapeQuality;
  label: string;
  chatAvailable: boolean;
  activeConversationId?: string | null;
}

interface DesktopState {
  providers: ProviderState[];
  connectedModels: ConnectedModel[];
  selectedModelId: string | null;
  conversations: CapturedConversation[];
  sideflowChats: SideflowChat[];
  /** Per-conversation pointer to the active follow-up thread. */
  activeSideflowChatByConversation: Record<string, string>;
  activeConversationId: string | null;
  preferences: {
    /** When false, the floating orb is hidden while collapsed; the shortcut still opens the panel. */
    showFloatingOrb: boolean;
    /** Set once the user finishes first-time setup so the checklist stops showing on the dashboard. */
    setupChecklistDismissed: boolean;
    /** Set after the one-time "SideFlow is running in the tray" notification. */
    trayHintShown: boolean;
    /** Electron accelerator that shows/hides the overlay. */
    toggleShortcut: string;
  };
  onboarding: {
    completed: boolean;
    completedAt: number | null;
    skipped: boolean;
  };
  extension: {
    connected: boolean;
    clients: number;
    lastSeenAt: number | null;
    lastSite: string | null;
    lastConversationId: string | null;
    lastError: string | null;
  };
  settings: AssistantSettings;
  providerCatalog: ProviderCatalogEntry[];
  /**
   * How the app is actually running right now. Not persisted, re-derived on
   * every launch — the difference between "the shortcut is configured" and
   * "the shortcut actually registered", which used to be invisible.
   */
  runtime?: RuntimeStatus;
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** How the assistant thinks, as opposed to preferences, which is how the app behaves. */
interface AssistantSettings {
  systemPrompt: {
    mode: 'default' | 'custom';
    /** May contain {{conversation}} to position the transcript. */
    custom: string;
  };
  /** Clamped to [0, 2]; omitted entirely for reasoning models that reject it. */
  temperature: number;
  context: {
    /** Clamped to [5, 200]. */
    maxScrapedMessages: number;
    /** Clamped to [1, 50]. */
    maxSideflowTurns: number;
  };
}

interface RuntimeStatus {
  shortcut: {
    accelerator: string | null;
    registered: boolean;
    /** 'already_taken' when another app owns the combination. */
    error: string | null;
  };
  secureStorage: {
    /** False on Linux without a keyring daemon. API keys cannot be stored at all. */
    available: boolean;
    /** Linux only, e.g. 'gnome_libsecret' / 'kwallet' / 'basic_text'. */
    backend: string | null;
  };
  nativeMessaging: {
    ok: boolean;
    /** Manifest paths successfully written. */
    written: string[];
    errors: string[];
  };
}

/** Envelope for operations that can fail in a way the user needs told about. */
interface SaveResult {
  ok: boolean;
  code: string;
  message?: string;
}

interface ElectronAPI {
  onContextUpdate: (cb: (data: OverlayContextPayload) => void) => () => void;
  onFocusInput?: (cb: () => void) => () => void;
  onOverlayMode?: (cb: (mode: 'collapsed' | 'expanded') => void) => () => void;
  onOverlayBoundsChanged?: (
    cb: (payload: { mode: 'collapsed' | 'expanded'; x: number; y: number }) => void,
  ) => () => void;
  getExpansionInfo?: () => Promise<{
    orbLeft: number;
    orbTop: number;
    originX: number;
    originY: number;
  }>;
  expandOverlay?: () => void;
  collapseOverlay?: () => void;
  moveOverlay?: (x: number, y: number) => Promise<{ x: number; y: number }>;
  saveOverlayPosition?: () => void;
  getModelsState?: () => Promise<ModelsState>;
  setSelectedModel?: (id: string) => void;
  onModelsState?: (cb: (state: ModelsState) => void) => () => void;
  getDesktopState?: () => Promise<DesktopState>;
  saveApiKey?: (payload: {
    providerId: string;
    apiKey: string;
    /** Omit to preserve the stored value; pass '' to clear it. */
    apiBaseUrl?: string;
  }) => Promise<{ state: DesktopState; result: SaveResult }>;
  /** Set a provider's base URL without touching its stored key. */
  setProviderConfig?: (payload: {
    providerId: string;
    apiBaseUrl: string;
  }) => Promise<DesktopState>;
  setShortcut?: (accelerator: string) => Promise<DesktopState>;
  setSettings?: (payload: DeepPartial<AssistantSettings>) => Promise<DesktopState>;
  /** One cheap non-streaming call, to prove the key and base URL actually work. */
  testProvider?: (
    providerId: string,
  ) => Promise<{ ok: boolean; latencyMs?: number; error: string | null }>;
  exportData?: (
    includeConversations: boolean,
  ) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  clearAllData?: () => Promise<{ ok: boolean; canceled?: boolean }>;
  resetOnboarding?: () => Promise<DesktopState>;
  openUserDataFolder?: () => Promise<void>;
  /** Overlay -> main: bring up the manager window on the settings tab. */
  openSettings?: () => void;
  onManagerNavigate?: (cb: (target: 'settings' | 'dashboard') => void) => () => void;
  removeApiKey?: (providerId: string) => Promise<DesktopState>;
  saveModel?: (payload: {
    providerId: string;
    label: string;
    modelId: string;
  }) => Promise<DesktopState>;
  removeModel?: (id: string) => Promise<DesktopState>;
  listOllamaModels?: () => Promise<{
    ok: boolean;
    models: Array<{
      modelId: string;
      label: string;
      paramSize: string;
      family: string;
      size: number;
    }>;
    error: string | null;
  }>;
  setActiveConversation?: (id: string) => Promise<DesktopState>;
  deleteConversation?: (id: string) => Promise<DesktopState>;
  completeOnboarding?: (payload?: { skipped?: boolean }) => Promise<DesktopState>;
  setPreferences?: (payload: {
    showFloatingOrb?: boolean;
    setupChecklistDismissed?: boolean;
    trayHintShown?: boolean;
    toggleShortcut?: string;
  }) => Promise<DesktopState>;
  askAssistant?: (payload: {
    question: string;
    conversationId?: string | null;
    mode?: 'regenerate';
  }) => Promise<{ ok: boolean; content: string; aborted?: boolean }>;
  cancelAssistant?: () => void;
  startSideflowChat?: (
    conversationId: string,
  ) => Promise<DesktopState & { newSideflowChatId?: string }>;
  setActiveSideflowChat?: (conversationId: string, chatId: string) => Promise<DesktopState>;
  deleteSideflowChat?: (chatId: string) => Promise<DesktopState>;
  onAssistantChunk?: (cb: (data: { text: string }) => void) => () => void;
  onAssistantDone?: (cb: (data: { fullText: string }) => void) => () => void;
  onAssistantError?: (cb: (data: { error: string }) => void) => () => void;
  launchOrb?: () => Promise<void>;
  onDesktopState?: (cb: (state: DesktopState) => void) => () => void;
}

interface Window {
  electronAPI?: ElectronAPI;
}
