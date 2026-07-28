const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  onContextUpdate: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('ctx', handler);
    return () => ipcRenderer.removeListener('ctx', handler);
  },
  onFocusInput: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('focus-input', handler);
    return () => ipcRenderer.removeListener('focus-input', handler);
  },
  getExpansionInfo: () => ipcRenderer.invoke('overlay-get-expansion-info'),
  expandOverlay: () => ipcRenderer.send('overlay-expand'),
  collapseOverlay: () => ipcRenderer.send('overlay-collapse'),
  moveOverlay: (x, y) => ipcRenderer.invoke('overlay-move', { x, y }),
  saveOverlayPosition: () => ipcRenderer.send('overlay-save-position'),
  onOverlayMode: (cb) => {
    const handler = (_event, mode) => cb(mode);
    ipcRenderer.on('overlay-mode', handler);
    return () => ipcRenderer.removeListener('overlay-mode', handler);
  },
  onOverlayBoundsChanged: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('overlay-bounds-changed', handler);
    return () => ipcRenderer.removeListener('overlay-bounds-changed', handler);
  },
  getModelsState: () => ipcRenderer.invoke('models-get-state'),
  setSelectedModel: (id) => ipcRenderer.send('models-set-selected', { id }),
  onModelsState: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('models-state', handler);
    return () => ipcRenderer.removeListener('models-state', handler);
  },
  getDesktopState: () => ipcRenderer.invoke('desktop-get-state'),
  setProviderConfig: (payload) => ipcRenderer.invoke('desktop-set-provider-config', payload),
  setShortcut: (accelerator) => ipcRenderer.invoke('desktop-set-shortcut', { accelerator }),
  setSettings: (payload) => ipcRenderer.invoke('desktop-set-settings', payload),
  testProvider: (providerId) => ipcRenderer.invoke('desktop-test-provider', { providerId }),
  exportData: (includeConversations) =>
    ipcRenderer.invoke('desktop-export-data', { includeConversations }),
  clearAllData: () => ipcRenderer.invoke('desktop-clear-all-data'),
  resetOnboarding: () => ipcRenderer.invoke('desktop-reset-onboarding'),
  openUserDataFolder: () => ipcRenderer.invoke('desktop-open-user-data'),
  openSettings: () => ipcRenderer.send('overlay-open-settings'),
  onManagerNavigate: (cb) => {
    const handler = (_event, target) => cb(target);
    ipcRenderer.on('manager-navigate', handler);
    return () => ipcRenderer.removeListener('manager-navigate', handler);
  },
  saveApiKey: (payload) => ipcRenderer.invoke('desktop-save-api-key', payload),
  removeApiKey: (providerId) => ipcRenderer.invoke('desktop-remove-api-key', { providerId }),
  saveModel: (payload) => ipcRenderer.invoke('desktop-save-model', payload),
  removeModel: (id) => ipcRenderer.invoke('desktop-remove-model', { id }),
  listOllamaModels: () => ipcRenderer.invoke('desktop-list-ollama-models'),
  setActiveConversation: (id) => ipcRenderer.invoke('desktop-set-active-conversation', { id }),
  deleteConversation: (id) => ipcRenderer.invoke('desktop-delete-conversation', { id }),
  completeOnboarding: (payload) => ipcRenderer.invoke('desktop-complete-onboarding', payload),
  setPreferences: (payload) => ipcRenderer.invoke('desktop-set-preferences', payload),
  askAssistant: (payload) => ipcRenderer.invoke('assistant-ask', payload),
  cancelAssistant: () => ipcRenderer.send('assistant-cancel'),
  startSideflowChat: (conversationId) =>
    ipcRenderer.invoke('desktop-start-sideflow-chat', { conversationId }),
  setActiveSideflowChat: (conversationId, chatId) =>
    ipcRenderer.invoke('desktop-set-active-sideflow-chat', {
      conversationId,
      chatId,
    }),
  deleteSideflowChat: (chatId) => ipcRenderer.invoke('desktop-delete-sideflow-chat', { chatId }),
  onAssistantChunk: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('assistant-chunk', handler);
    return () => ipcRenderer.removeListener('assistant-chunk', handler);
  },
  onAssistantDone: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('assistant-done', handler);
    return () => ipcRenderer.removeListener('assistant-done', handler);
  },
  onAssistantError: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('assistant-error', handler);
    return () => ipcRenderer.removeListener('assistant-error', handler);
  },
  launchOrb: () => ipcRenderer.invoke('desktop-launch-orb'),
  onDesktopState: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('desktop-state', handler);
    return () => ipcRenderer.removeListener('desktop-state', handler);
  },
});
