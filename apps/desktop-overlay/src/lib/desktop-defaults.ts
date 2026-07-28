/** Initial manager UI state — aligned with `electron/desktop-state.js` DEFAULT_STATE (+ providerCatalog). */
export const DEFAULT_DESKTOP_STATE: DesktopState = {
  providers: [],
  connectedModels: [],
  selectedModelId: null,
  conversations: [],
  sideflowChats: [],
  activeSideflowChatByConversation: {},
  activeConversationId: null,
  preferences: {
    showFloatingOrb: true,
    setupChecklistDismissed: false,
    trayHintShown: false,
    // Mirrors DEFAULT_SHORTCUT in electron/constants.js. Deliberately not
    // Ctrl+Q, which is the conventional Quit accelerator on Windows and Linux.
    toggleShortcut: 'CommandOrControl+Shift+Space',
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
  providerCatalog: [],
};
