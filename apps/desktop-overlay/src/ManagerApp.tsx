import { Orbit, Pencil, Settings, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MainAppSidebar } from './components/manager/MainAppSidebar';
import { OllamaModelPicker } from './components/manager/OllamaModelPicker';
import { Onboarding } from './components/manager/Onboarding';
import {
  countBySite,
  filterBySite,
  type SiteFilter,
  SiteFilterTabs,
} from './components/manager/SiteFilterTabs';
import { AssistantSettingsSection } from './components/manager/settings/AssistantSettingsSection';
import { DataSection } from './components/manager/settings/DataSection';
import { ShortcutSection } from './components/manager/settings/ShortcutSection';
import type { TabId } from './components/manager/types';
import { DEFAULT_DESKTOP_STATE } from './lib/desktop-defaults';
import { formatAccelerator, formatTimestamp } from './lib/format';
import { RichTextContent } from './lib/renderRichText';

type SelectedDetail = { kind: 'synced' | 'sideflow'; id: string | null };

export default function ManagerApp() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [chatMode, setChatMode] = useState<'synced' | 'sideflow'>('synced');
  const [siteFilter, setSiteFilter] = useState<SiteFilter>('all');
  const [desktopState, setDesktopState] = useState<DesktopState>(DEFAULT_DESKTOP_STATE);
  const [selectedDetail, setSelectedDetail] = useState<SelectedDetail>({
    kind: 'synced',
    id: null,
  });
  const [providerId, setProviderId] = useState('openai');
  const [apiKey, setApiKey] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [modelProviderId, setModelProviderId] = useState('openai');
  const [modelId, setModelId] = useState('');
  const [modelLabel, setModelLabel] = useState('');
  const [userError, setUserError] = useState<string | null>(null);

  const reportError = useCallback((label: string, err: unknown) => {
    console.error(label, err);
    setUserError(`${label}: ${err instanceof Error ? err.message : String(err)}`);
  }, []);

  const visibleConversations = useMemo(
    () => filterBySite(desktopState.conversations, (c) => c.site, siteFilter),
    [desktopState.conversations, siteFilter],
  );

  const visibleSideflowChats = useMemo(
    () => filterBySite(desktopState.sideflowChats, (c) => c.sourceSite, siteFilter),
    [desktopState.sideflowChats, siteFilter],
  );

  /** Counts for the tab row, from whichever list is currently on screen. */
  const siteCounts = useMemo(() => {
    return countBySite(
      chatMode === 'synced'
        ? desktopState.conversations.map((c) => c.site)
        : desktopState.sideflowChats.map((c) => c.sourceSite),
    );
  }, [chatMode, desktopState.conversations, desktopState.sideflowChats]);

  const activeConversation = useMemo(
    () =>
      desktopState.conversations.find((item) => item.id === desktopState.activeConversationId) ??
      desktopState.conversations[0] ??
      null,
    [desktopState.activeConversationId, desktopState.conversations],
  );

  // Falls back within the visible list, so the detail pane never shows a chat
  // the site filter has hidden.
  const activeSideflowChat = useMemo(
    () =>
      visibleSideflowChats.find((item) => item.id === selectedDetail.id) ??
      visibleSideflowChats[0] ??
      null,
    [visibleSideflowChats, selectedDetail.id],
  );

  const activeModel = useMemo(
    () =>
      desktopState.connectedModels.find((m) => m.id === desktopState.selectedModelId) ??
      desktopState.connectedModels[0] ??
      null,
    [desktopState.connectedModels, desktopState.selectedModelId],
  );

  const lastSideflowChat = useMemo(
    () => desktopState.sideflowChats[0] ?? null,
    [desktopState.sideflowChats],
  );

  useEffect(() => {
    document.documentElement.dataset.sideflowUi = 'manager';
    const cleanups: Array<() => void> = [];
    if (window.electronAPI?.onDesktopState) {
      cleanups.push(window.electronAPI.onDesktopState((state) => setDesktopState(state)));
    }
    if (window.electronAPI?.getDesktopState) {
      void window.electronAPI.getDesktopState().then((state) => setDesktopState(state));
    }
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  useEffect(() => {
    if (selectedDetail.kind !== chatMode) {
      setSelectedDetail((current) => ({ ...current, kind: chatMode }));
    }
  }, [chatMode, selectedDetail.kind]);

  // Keep the selection inside whatever the list is currently showing. Checked
  // against the *filtered* lists so switching site does not leave the detail
  // pane on a conversation that is no longer listed beside it.
  useEffect(() => {
    if (selectedDetail.kind === 'synced') {
      if (
        selectedDetail.id == null ||
        !visibleConversations.some((item) => item.id === selectedDetail.id)
      ) {
        setSelectedDetail({ kind: 'synced', id: visibleConversations[0]?.id ?? null });
      }
      return;
    }
    if (
      selectedDetail.id == null ||
      !visibleSideflowChats.some((item) => item.id === selectedDetail.id)
    ) {
      setSelectedDetail({ kind: 'sideflow', id: visibleSideflowChats[0]?.id ?? null });
    }
  }, [visibleConversations, visibleSideflowChats, selectedDetail.id, selectedDetail.kind]);

  const statusTone = desktopState.extension.connected
    ? 'bg-emerald-300/80'
    : desktopState.extension.lastError
      ? 'bg-rose-300/80'
      : 'bg-amber-200/80';

  // Render the shortcut that is actually registered, not a hardcoded string.
  const shortcutLabel = formatAccelerator(
    desktopState.runtime?.shortcut.accelerator ?? desktopState.preferences?.toggleShortcut,
  );

  const launchOrbButtonLabel =
    desktopState.preferences?.showFloatingOrb !== false ? 'Focus Orb' : 'Open chat';

  const setupChecks = {
    extensionConnected: desktopState.extension.connected,
    hasProviderKey: desktopState.providers.some((provider) => provider.keyConfigured),
    hasModel: desktopState.connectedModels.length > 0,
  };
  const setupComplete =
    setupChecks.hasProviderKey && setupChecks.hasModel && setupChecks.extensionConnected;
  const setupChecklistDismissed = desktopState.preferences?.setupChecklistDismissed === true;

  // Show the checklist only during first-time setup. Once every step has been
  // satisfied at least once, dismiss it permanently so it doesn't reappear on
  // later launches (e.g. when the extension temporarily disconnects).
  useEffect(() => {
    if (setupComplete && !setupChecklistDismissed) {
      window.electronAPI
        ?.setPreferences?.({ setupChecklistDismissed: true })
        .then(setDesktopState)
        .catch((err) => reportError('Failed to update setup checklist', err));
    }
  }, [setupComplete, setupChecklistDismissed, setDesktopState, reportError]);

  const dismissSetupChecklist = useCallback(() => {
    window.electronAPI
      ?.setPreferences?.({ setupChecklistDismissed: true })
      .then(setDesktopState)
      .catch((err) => reportError('Failed to update setup checklist', err));
  }, [setDesktopState, reportError]);

  /* ------------------------------------------------------------------ */
  /*  Onboarding wizard                                                 */
  /* ------------------------------------------------------------------ */
  if (!desktopState.onboarding.completed) {
    return (
      <Onboarding
        desktopState={desktopState}
        setDesktopState={setDesktopState}
        reportError={reportError}
      />
    );
  }

  /* ------------------------------------------------------------------ */
  /*  Main app (post-onboarding)                                        */
  /* ------------------------------------------------------------------ */
  return (
    <div className="manager-shell h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(121,182,255,0.18),transparent_28%),linear-gradient(180deg,#0d1422,#0a111d)] text-white">
      <div className="mx-auto flex h-full max-w-[1440px] flex-col px-6 py-6">
        <header className="flex shrink-0 items-center justify-between gap-4 rounded-[28px] border border-white/10 bg-white/[0.05] px-6 py-5 shadow-[var(--sf-shadow-soft)]">
          <div>
            <div className="text-[12px] font-semibold tracking-[0.24em] text-[color:var(--sf-text-2)]">
              SIDEFLOW DESKTOP
            </div>
            <div className="mt-2 max-w-[720px] text-[14px] text-[color:var(--sf-text-2)]">
              Manage providers, API keys, synced chats, and extension health here. The orb remains a
              separate overlay for chat.
            </div>
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.92),rgba(127,147,255,0.88))] px-4 py-2 text-[13px] text-white transition-all duration-200 hover:brightness-110 active:scale-[0.97]"
            onClick={() => void window.electronAPI?.launchOrb?.()}
          >
            <Orbit size={15} />
            {launchOrbButtonLabel}
          </button>
        </header>

        {userError ? (
          <div
            role="alert"
            className="mt-3 flex shrink-0 items-start justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-[13px] text-rose-100"
          >
            <span className="min-w-0 flex-1 leading-snug">{userError}</span>
            <button
              type="button"
              className="shrink-0 rounded-lg border border-white/15 px-2 py-1 text-[12px] text-white/90 hover:bg-white/10"
              onClick={() => setUserError(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Runtime problems the user cannot otherwise see. Each of these used
            to fail with nothing but a console warning, leaving a feature dead
            while the UI looked fine. */}
        {desktopState.runtime && !desktopState.runtime.secureStorage.available ? (
          <div
            role="alert"
            className="mt-3 shrink-0 rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-[13px] text-rose-100"
          >
            <div className="font-medium">Your OS keychain is unavailable</div>
            <div className="mt-1 leading-snug text-rose-100/85">
              SideFlow encrypts API keys with your system keychain and will not store them in
              plaintext, so keys cannot be saved right now.
              {desktopState.runtime.secureStorage.backend
                ? ` Detected backend: ${desktopState.runtime.secureStorage.backend}.`
                : ''}{' '}
              On Linux this usually means no keyring daemon is running — installing
              <code className="mx-1 rounded bg-black/25 px-1 font-mono">gnome-keyring</code>
              or <code className="mx-1 rounded bg-black/25 px-1 font-mono">kwallet</code> fixes it.
            </div>
          </div>
        ) : null}

        {desktopState.runtime?.nativeMessaging &&
        !desktopState.runtime.nativeMessaging.ok &&
        desktopState.runtime.nativeMessaging.errors.length > 0 ? (
          <div
            role="alert"
            className="mt-3 shrink-0 rounded-2xl border border-amber-300/35 bg-amber-400/10 px-4 py-3 text-[13px] text-amber-100"
          >
            <div className="font-medium">The browser extension cannot connect</div>
            <div className="mt-1 leading-snug text-amber-100/85">
              SideFlow could not register its native messaging host, so the extension will never
              reach the desktop app.
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] text-amber-100/75">
              {desktopState.runtime.nativeMessaging.errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {desktopState.runtime?.shortcut && !desktopState.runtime.shortcut.registered ? (
          <div
            role="alert"
            className="mt-3 shrink-0 rounded-2xl border border-amber-300/35 bg-amber-400/10 px-4 py-3 text-[13px] text-amber-100"
          >
            <span className="font-medium">
              {formatAccelerator(desktopState.runtime.shortcut.accelerator)}
            </span>{' '}
            could not be registered — another application already owns it. Choose a different
            shortcut in Settings.
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)] gap-5 pt-5">
          <MainAppSidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            statusTone={statusTone}
            desktopState={desktopState}
          />

          {/* Main content area */}
          <main className="min-h-0 overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-5 shadow-[var(--sf-shadow-soft)]">
            {/* ============================================================ */}
            {/*  HOME TAB                                                    */}
            {/* ============================================================ */}
            {activeTab === 'home' ? (
              <div className="flex h-full flex-col gap-5 overflow-y-auto sf-scrollbar pr-1">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                    Dashboard
                  </div>
                  <h2 className="mt-2 text-[22px] font-semibold text-white">Overview</h2>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {/* Extension card */}
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                    <div className="flex items-center gap-2.5">
                      <div className={`h-3 w-3 rounded-full ${statusTone}`} />
                      <div className="text-[12px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                        Extension
                      </div>
                    </div>
                    <div className="mt-3 text-[20px] font-medium text-white">
                      {desktopState.extension.connected ? 'Connected' : 'Disconnected'}
                    </div>
                    <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                      Last seen: {formatTimestamp(desktopState.extension.lastSeenAt)}
                    </div>
                  </div>

                  {/* Active model card */}
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                    <div className="text-[12px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                      Active model
                    </div>
                    {activeModel ? (
                      <>
                        <div className="mt-3 truncate text-[20px] font-medium text-white">
                          {activeModel.label}
                        </div>
                        <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                          {activeModel.providerLabel ?? activeModel.providerId ?? 'Provider'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-3 text-[20px] font-medium text-[color:var(--sf-text-2)]">
                          None
                        </div>
                        <button
                          type="button"
                          className="mt-2 text-[12px] text-blue-300/80 hover:text-blue-200"
                          onClick={() => setActiveTab('settings')}
                        >
                          Configure in Settings
                        </button>
                      </>
                    )}
                  </div>

                  {/* Synced chats card */}
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                    <div className="text-[12px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                      Synced chats
                    </div>
                    <div className="mt-3 text-[20px] font-medium text-white">
                      {desktopState.conversations.length}
                    </div>
                    <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                      {desktopState.conversations.length > 0
                        ? `Latest: ${desktopState.conversations[0]?.site.toUpperCase()}`
                        : 'No conversations synced yet'}
                    </div>
                  </div>

                  {/* Recent activity card */}
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                    <div className="text-[12px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                      Recent activity
                    </div>
                    {lastSideflowChat ? (
                      <>
                        <div className="mt-3 line-clamp-1 text-[14px] font-medium text-white">
                          {lastSideflowChat.title}
                        </div>
                        <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                          {formatTimestamp(lastSideflowChat.updatedAt)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-3 text-[14px] font-medium text-[color:var(--sf-text-2)]">
                          No activity yet
                        </div>
                        <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                          Ask something from the orb to get started
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Quick actions */}
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2.5 text-[13px] text-[color:var(--sf-text-2)] transition-colors hover:bg-white/[0.1]"
                    onClick={() => setActiveTab('settings')}
                  >
                    <Settings size={14} />
                    Open Settings
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-full border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.92),rgba(127,147,255,0.88))] px-4 py-2.5 text-[13px] text-white transition-all duration-200 hover:brightness-110 active:scale-[0.97]"
                    onClick={() => void window.electronAPI?.launchOrb?.()}
                  >
                    <Orbit size={14} />
                    {launchOrbButtonLabel}
                  </button>
                </div>

                {/* Setup checklist (first-time setup only; dismissed once complete) */}
                {!setupChecklistDismissed ? (
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-[13px] font-medium text-white">Setup checklist</div>
                      <button
                        type="button"
                        onClick={dismissSetupChecklist}
                        aria-label="Dismiss setup checklist"
                        className="grid h-6 w-6 place-items-center rounded-full text-[13px] text-[color:var(--sf-text-2)] hover:bg-white/[0.06] hover:text-white"
                      >
                        {'×'}
                      </button>
                    </div>
                    <div className="mt-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`grid h-6 w-6 place-items-center rounded-full text-[10px] ${setupChecks.hasProviderKey ? 'border border-emerald-300/30 bg-emerald-400/20 text-emerald-200' : 'border border-white/12 bg-white/[0.06] text-[color:var(--sf-text-2)]'}`}
                        >
                          {setupChecks.hasProviderKey ? '\u2713' : '1'}
                        </div>
                        <div
                          className={`text-[13px] ${setupChecks.hasProviderKey ? 'text-[color:var(--sf-text-2)] line-through' : 'text-white'}`}
                        >
                          Add a provider API key
                        </div>
                        {!setupChecks.hasProviderKey ? (
                          <button
                            type="button"
                            className="ml-auto text-[12px] text-blue-300/80 hover:text-blue-200"
                            onClick={() => setActiveTab('settings')}
                          >
                            Go to Settings
                          </button>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <div
                          className={`grid h-6 w-6 place-items-center rounded-full text-[10px] ${setupChecks.hasModel ? 'border border-emerald-300/30 bg-emerald-400/20 text-emerald-200' : 'border border-white/12 bg-white/[0.06] text-[color:var(--sf-text-2)]'}`}
                        >
                          {setupChecks.hasModel ? '\u2713' : '2'}
                        </div>
                        <div
                          className={`text-[13px] ${setupChecks.hasModel ? 'text-[color:var(--sf-text-2)] line-through' : 'text-white'}`}
                        >
                          Connect a model
                        </div>
                        {!setupChecks.hasModel ? (
                          <button
                            type="button"
                            className="ml-auto text-[12px] text-blue-300/80 hover:text-blue-200"
                            onClick={() => setActiveTab('settings')}
                          >
                            Go to Settings
                          </button>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <div
                          className={`grid h-6 w-6 place-items-center rounded-full text-[10px] ${setupChecks.extensionConnected ? 'border border-emerald-300/30 bg-emerald-400/20 text-emerald-200' : 'border border-white/12 bg-white/[0.06] text-[color:var(--sf-text-2)]'}`}
                        >
                          {setupChecks.extensionConnected ? '\u2713' : '3'}
                        </div>
                        <div
                          className={`text-[13px] ${setupChecks.extensionConnected ? 'text-[color:var(--sf-text-2)] line-through' : 'text-white'}`}
                        >
                          Connect the browser extension
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* ============================================================ */}
            {/*  CHATS TAB (unchanged)                                       */}
            {/* ============================================================ */}
            {activeTab === 'chats' ? (
              <div className="grid h-full min-h-0 grid-cols-[360px_minmax(0,1fr)] gap-4">
                <section className="flex min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04] p-3">
                  <div className="px-2 pb-3 pt-2">
                    <div className="inline-flex rounded-full border border-white/10 bg-white/[0.05] p-1">
                      <button
                        type="button"
                        className={
                          chatMode === 'synced'
                            ? 'rounded-full bg-white/[0.12] px-4 py-2 text-[12px] font-medium text-white'
                            : 'rounded-full px-4 py-2 text-[12px] font-medium text-[color:var(--sf-text-2)] hover:bg-white/[0.06]'
                        }
                        onClick={() => setChatMode('synced')}
                      >
                        Synced chats
                      </button>
                      <button
                        type="button"
                        className={
                          chatMode === 'sideflow'
                            ? 'rounded-full bg-white/[0.12] px-4 py-2 text-[12px] font-medium text-white'
                            : 'rounded-full px-4 py-2 text-[12px] font-medium text-[color:var(--sf-text-2)] hover:bg-white/[0.06]'
                        }
                        onClick={() => setChatMode('sideflow')}
                      >
                        Chats with SideFlow
                      </button>
                    </div>

                    <div className="mt-3">
                      <SiteFilterTabs
                        value={siteFilter}
                        counts={siteCounts}
                        onChange={setSiteFilter}
                      />
                    </div>
                  </div>

                  <div className="sf-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto px-1 pb-1 pr-2">
                    {chatMode === 'synced' ? (
                      visibleConversations.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-white/12 px-4 py-6 text-[13px] text-[color:var(--sf-text-2)]">
                          {siteFilter === 'all'
                            ? 'No synced chats yet. Keep the desktop app open, then browse with the extension enabled.'
                            : `No synced chats from ${siteFilter} yet.`}
                        </div>
                      ) : (
                        visibleConversations.map((conversation) => {
                          const active =
                            selectedDetail.kind === 'synced' &&
                            conversation.id === selectedDetail.id;
                          return (
                            <button
                              key={conversation.id}
                              type="button"
                              className={
                                active
                                  ? 'block w-full rounded-2xl border border-white/16 bg-white/[0.09] px-4 py-3 text-left'
                                  : 'block w-full rounded-2xl border border-transparent bg-white/[0.03] px-4 py-3 text-left hover:border-white/10 hover:bg-white/[0.07]'
                              }
                              onClick={async () => {
                                try {
                                  const nextState =
                                    await window.electronAPI?.setActiveConversation?.(
                                      conversation.id,
                                    );
                                  if (nextState) setDesktopState(nextState);
                                  setSelectedDetail({
                                    kind: 'synced',
                                    id: conversation.id,
                                  });
                                } catch (e) {
                                  reportError('Could not select conversation', e);
                                }
                              }}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="text-[12px] font-medium text-white">
                                  {conversation.site.toUpperCase()}
                                </div>
                                <div className="text-[10px] text-[color:var(--sf-muted)]">
                                  {formatTimestamp(conversation.updatedAt)}
                                </div>
                              </div>
                              <div className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
                                {conversation.lastMessagePreview}
                              </div>
                              <div className="mt-3 text-[10px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                                {conversation.messageCount} messages
                              </div>
                            </button>
                          );
                        })
                      )
                    ) : visibleSideflowChats.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/12 px-4 py-6 text-[13px] text-[color:var(--sf-text-2)]">
                        {siteFilter === 'all'
                          ? 'No SideFlow chats yet. Ask something from the orb and it will appear here linked to its synced source chat.'
                          : `No SideFlow chats from ${siteFilter} yet.`}
                      </div>
                    ) : (
                      visibleSideflowChats.map((chat) => {
                        const active =
                          selectedDetail.kind === 'sideflow' && chat.id === selectedDetail.id;
                        return (
                          <button
                            key={chat.id}
                            type="button"
                            className={
                              active
                                ? 'block w-full rounded-2xl border border-white/16 bg-white/[0.09] px-4 py-3 text-left'
                                : 'block w-full rounded-2xl border border-transparent bg-white/[0.03] px-4 py-3 text-left hover:border-white/10 hover:bg-white/[0.07]'
                            }
                            onClick={() =>
                              setSelectedDetail({
                                kind: 'sideflow',
                                id: chat.id,
                              })
                            }
                          >
                            <div className="text-[12px] font-medium text-white">{chat.title}</div>
                            <div className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                              Based on {chat.sourceLabel}
                            </div>
                            <div className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
                              {chat.lastMessagePreview}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                <section className="flex min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
                  {chatMode === 'sideflow' && activeSideflowChat ? (
                    <>
                      <div className="shrink-0 text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                        SideFlow chat
                      </div>
                      <div className="mt-2 text-[15px] text-[color:var(--sf-text)]">
                        {activeSideflowChat.title}
                      </div>
                      <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                        Based on {activeSideflowChat.sourceLabel}
                      </div>
                      <div className="mt-2 text-[11px] uppercase tracking-[0.16em] text-[color:var(--sf-muted)]">
                        {formatTimestamp(activeSideflowChat.updatedAt)}
                      </div>
                      <div className="sf-scrollbar mt-4 min-h-0 flex-1 overflow-y-auto pr-2">
                        <div className="space-y-3">
                          {activeSideflowChat.messages.map((message) => (
                            <div
                              key={message.id}
                              className={
                                message.role === 'user' ? 'flex justify-end' : 'flex justify-start'
                              }
                            >
                              <div
                                className={
                                  message.role === 'user'
                                    ? 'max-w-[78%] rounded-[18px] border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.86),rgba(127,147,255,0.82))] px-4 py-3 text-[13px] leading-relaxed text-white'
                                    : 'max-w-[78%] rounded-[18px] border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-strong)] px-4 py-3 text-[13px] leading-relaxed text-[color:var(--sf-text)]'
                                }
                              >
                                <RichTextContent content={message.content} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex shrink-0 items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                            Synced conversation
                          </div>
                          <div className="mt-2 text-[15px] text-[color:var(--sf-text)]">
                            {activeConversation
                              ? activeConversation.site.toUpperCase()
                              : 'No conversation selected'}
                          </div>
                        </div>
                        {activeConversation ? (
                          <button
                            type="button"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-rose-200/18 bg-rose-300/10 text-rose-100 transition-colors hover:bg-rose-300/16"
                            title="Delete synced chat"
                            onClick={async () => {
                              const confirmed = window.confirm(
                                "Are you sure you want to delete it? This action can't be undone.",
                              );
                              if (!confirmed) return;
                              try {
                                const nextState = await window.electronAPI?.deleteConversation?.(
                                  activeConversation.id,
                                );
                                if (nextState) {
                                  setDesktopState(nextState);
                                  setSelectedDetail({
                                    kind: 'synced',
                                    id: nextState.conversations[0]?.id ?? null,
                                  });
                                }
                              } catch (e) {
                                reportError('Delete conversation failed', e);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        ) : null}
                      </div>
                      <div className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
                        {activeConversation?.url ||
                          'Select a captured conversation to inspect its source.'}
                      </div>
                      <div className="sf-scrollbar mt-4 min-h-0 flex-1 overflow-y-auto pr-2">
                        {activeConversation ? (
                          <div className="space-y-3">
                            {activeConversation.messages.map((message) => (
                              <div
                                key={message.id}
                                className={
                                  message.role === 'user'
                                    ? 'flex justify-end'
                                    : 'flex justify-start'
                                }
                              >
                                <div
                                  className={
                                    message.role === 'user'
                                      ? 'max-w-[78%] rounded-[18px] border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.86),rgba(127,147,255,0.82))] px-4 py-3 text-[13px] leading-relaxed text-white'
                                      : 'max-w-[78%] rounded-[18px] border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-strong)] px-4 py-3 text-[13px] leading-relaxed text-[color:var(--sf-text)]'
                                  }
                                >
                                  <RichTextContent content={message.content} />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-dashed border-white/12 px-4 py-6 text-[13px] text-[color:var(--sf-text-2)]">
                            No synced content yet.
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </section>
              </div>
            ) : null}

            {/* ============================================================ */}
            {/*  SETTINGS TAB                                                */}
            {/* ============================================================ */}
            {activeTab === 'settings' ? (
              <div className="sf-scrollbar h-full space-y-6 overflow-y-auto pr-1">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                    Configuration
                  </div>
                  <h2 className="mt-2 text-[22px] font-semibold text-white">Settings</h2>
                </div>

                <AssistantSettingsSection
                  settings={desktopState.settings}
                  onChange={(patch) => {
                    window.electronAPI
                      ?.setSettings?.(patch)
                      .then(setDesktopState)
                      .catch((e) => reportError('Update settings failed', e));
                  }}
                />

                <ShortcutSection
                  accelerator={
                    desktopState.runtime?.shortcut.accelerator ??
                    desktopState.preferences.toggleShortcut
                  }
                  runtime={desktopState.runtime}
                  onChange={(next) => {
                    window.electronAPI
                      ?.setShortcut?.(next)
                      .then(setDesktopState)
                      .catch((e) => reportError('Update shortcut failed', e));
                  }}
                />

                {/* --- SideFlow chat access (orb vs shortcut) --- */}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                  <div className="text-[13px] font-medium text-white">SideFlow chat access</div>
                  <p className="mt-2 max-w-[80ch] text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
                    Choose how you open the on-screen chat. The global shortcut{' '}
                    <span className="rounded border border-white/12 bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-[color:var(--sf-text)]">
                      {shortcutLabel}
                    </span>{' '}
                    toggles the chat panel.
                  </p>
                  <div className="mt-4 space-y-3">
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 transition-colors hover:bg-white/[0.06]">
                      <input
                        type="radio"
                        name="sideflow-chat-access"
                        className="mt-1"
                        checked={desktopState.preferences?.showFloatingOrb !== false}
                        onChange={async () => {
                          try {
                            const next = await window.electronAPI?.setPreferences?.({
                              showFloatingOrb: true,
                            });
                            if (next) setDesktopState(next);
                          } catch (e) {
                            reportError('Update preferences failed', e);
                          }
                        }}
                      />
                      <div>
                        <div className="text-[13px] text-white">Floating orb</div>
                        <div className="mt-1 text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
                          Keep the small orb on screen. Click it or press {shortcutLabel} to expand
                          the chat.
                        </div>
                      </div>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 transition-colors hover:bg-white/[0.06]">
                      <input
                        type="radio"
                        name="sideflow-chat-access"
                        className="mt-1"
                        checked={desktopState.preferences?.showFloatingOrb === false}
                        onChange={async () => {
                          try {
                            const next = await window.electronAPI?.setPreferences?.({
                              showFloatingOrb: false,
                            });
                            if (next) setDesktopState(next);
                          } catch (e) {
                            reportError('Update preferences failed', e);
                          }
                        }}
                      />
                      <div>
                        <div className="text-[13px] text-white">Keyboard shortcut only</div>
                        <div className="mt-1 text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
                          Hide the orb when the chat is closed. Press {shortcutLabel} to open or
                          close the chat panel.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* --- Provider Keys section --- */}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                  <div className="text-[13px] font-medium text-white">Provider Keys</div>
                  <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="space-y-3">
                      {desktopState.providerCatalog.map((provider) => {
                        const configured = desktopState.providers.find(
                          (item) => item.id === provider.id,
                        );
                        const keychainFailed = configured?.status === 'secure_storage_unavailable';
                        return (
                          <div
                            key={provider.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3"
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] text-white">{provider.label}</div>
                              <div className="mt-1 text-[12px] text-[color:var(--sf-text-2)]">
                                {keychainFailed
                                  ? 'Your OS keychain is unavailable, so the key was not saved'
                                  : configured?.keyConfigured
                                    ? 'API key stored locally'
                                    : provider.needsKey
                                      ? 'No API key configured'
                                      : 'Key optional'}
                              </div>
                              {/* The stored base URL used to be invisible and
                                  uneditable once saved, which made a wrong one
                                  impossible to diagnose. */}
                              {configured?.apiBaseUrl ? (
                                <div className="mt-1 truncate font-mono text-[11px] text-[color:var(--sf-text-2)]">
                                  {configured.apiBaseUrl}
                                </div>
                              ) : null}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <div
                                className={
                                  keychainFailed
                                    ? 'rounded-full border border-rose-200/25 bg-rose-300/10 px-3 py-1 text-[11px] text-rose-100'
                                    : configured?.keyConfigured
                                      ? 'rounded-full border border-emerald-200/20 bg-emerald-300/10 px-3 py-1 text-[11px] text-white'
                                      : 'rounded-full border border-white/12 bg-white/10 px-3 py-1 text-[11px] text-[color:var(--sf-text-2)]'
                                }
                              >
                                {keychainFailed
                                  ? 'Keychain unavailable'
                                  : configured?.keyConfigured
                                    ? 'Configured'
                                    : 'Missing'}
                              </div>
                              <button
                                type="button"
                                title="Edit base URL"
                                className="grid h-8 w-8 place-items-center rounded-full border border-white/12 bg-white/10 text-[color:var(--sf-text-2)] hover:bg-white/14"
                                onClick={() => {
                                  setProviderId(provider.id);
                                  setApiBaseUrl(configured?.apiBaseUrl ?? '');
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                              {configured?.keyConfigured ? (
                                <button
                                  type="button"
                                  className="grid h-8 w-8 place-items-center rounded-full border border-white/12 bg-white/10 text-[color:var(--sf-text-2)] hover:bg-white/14"
                                  onClick={async () => {
                                    try {
                                      const nextState = await window.electronAPI?.removeApiKey?.(
                                        provider.id,
                                      );
                                      if (nextState) setDesktopState(nextState);
                                    } catch (e) {
                                      reportError('Remove API key failed', e);
                                    }
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-[20px] border border-white/10 bg-white/[0.04] p-4">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                        Save key
                      </div>
                      <div className="mt-4 space-y-3">
                        <label className="block">
                          <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                            Provider
                          </span>
                          <select
                            value={providerId}
                            className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none"
                            onChange={(e) => setProviderId(e.target.value)}
                          >
                            {desktopState.providerCatalog.map((provider) => (
                              <option key={provider.id} value={provider.id}>
                                {provider.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                            API key
                          </span>
                          <input
                            value={apiKey}
                            type="password"
                            className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-[color:var(--sf-muted)]"
                            placeholder="sk-..."
                            onChange={(e) => setApiKey(e.target.value)}
                          />
                        </label>
                        <label className="block">
                          <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                            Base URL
                          </span>
                          <input
                            value={apiBaseUrl}
                            className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-[color:var(--sf-muted)]"
                            placeholder="Optional override"
                            onChange={(e) => setApiBaseUrl(e.target.value)}
                          />
                        </label>
                        <button
                          type="button"
                          className="w-full rounded-2xl border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.86),rgba(127,147,255,0.82))] px-4 py-3 text-[13px] text-white transition-all duration-200 hover:brightness-110"
                          onClick={async () => {
                            if (!providerId) return;
                            const key = apiKey.trim();
                            const baseUrl = apiBaseUrl.trim();
                            // Allow saving with either a key or just a base URL.
                            // Ollama and Custom need no key at all, and requiring
                            // one made a custom endpoint impossible to configure.
                            if (!key && !baseUrl) return;
                            try {
                              if (!key) {
                                const nextState = await window.electronAPI?.setProviderConfig?.({
                                  providerId,
                                  apiBaseUrl: baseUrl,
                                });
                                if (nextState) setDesktopState(nextState);
                                return;
                              }
                              const outcome = await window.electronAPI?.saveApiKey?.({
                                providerId,
                                apiKey: key,
                                apiBaseUrl: baseUrl,
                              });
                              if (outcome?.state) setDesktopState(outcome.state);
                              // Saving can genuinely fail — most often because the
                              // OS keychain is unavailable. Say so instead of
                              // clearing the field and showing "Missing".
                              if (outcome && !outcome.result.ok) {
                                setUserError(
                                  outcome.result.message ?? 'Could not save the API key.',
                                );
                                return;
                              }
                              setApiKey('');
                            } catch (e) {
                              reportError('Save API key failed', e);
                            }
                          }}
                        >
                          Save key securely
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* --- Model Configuration section --- */}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                  <div className="text-[13px] font-medium text-white">Model Configuration</div>
                  <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="space-y-3">
                      {desktopState.connectedModels.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-white/12 px-4 py-6 text-[13px] text-[color:var(--sf-text-2)]">
                          No models connected yet.
                        </div>
                      ) : (
                        desktopState.connectedModels.map((model) => {
                          const active = model.id === desktopState.selectedModelId;
                          return (
                            <div
                              key={model.id}
                              className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-[14px] text-white">{model.label}</div>
                                <div className="mt-1 text-[12px] text-[color:var(--sf-text-2)]">
                                  {(model.providerLabel ?? model.providerId) || 'Provider'} &bull;{' '}
                                  {model.modelId ?? model.id}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  className={
                                    active
                                      ? 'rounded-full border border-emerald-200/20 bg-emerald-300/10 px-3 py-1 text-[11px] text-white'
                                      : 'rounded-full border border-white/12 bg-white/10 px-3 py-1 text-[11px] text-white hover:bg-white/14'
                                  }
                                  onClick={() => window.electronAPI?.setSelectedModel?.(model.id)}
                                >
                                  {active ? 'Selected' : 'Use'}
                                </button>
                                <button
                                  type="button"
                                  className="grid h-8 w-8 place-items-center rounded-full border border-white/12 bg-white/10 text-[color:var(--sf-text-2)] hover:bg-white/14"
                                  onClick={async () => {
                                    try {
                                      const nextState = await window.electronAPI?.removeModel?.(
                                        model.id,
                                      );
                                      if (nextState) setDesktopState(nextState);
                                    } catch (e) {
                                      reportError('Remove model failed', e);
                                    }
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="rounded-[20px] border border-white/10 bg-white/[0.04] p-4">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                        Connect model
                      </div>
                      <div className="mt-4 space-y-3">
                        <label className="block">
                          <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                            Provider
                          </span>
                          <select
                            value={modelProviderId}
                            className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none"
                            onChange={(e) => setModelProviderId(e.target.value)}
                          >
                            {desktopState.providerCatalog.map((provider) => (
                              <option key={provider.id} value={provider.id}>
                                {provider.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {modelProviderId === 'ollama' ? (
                          <OllamaModelPicker
                            connectedModels={desktopState.connectedModels}
                            selectedModelId={desktopState.selectedModelId}
                            onStateChange={setDesktopState}
                            reportError={reportError}
                          />
                        ) : (
                          <>
                            <label className="block">
                              <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                                Model ID
                              </span>
                              <input
                                value={modelId}
                                className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-[color:var(--sf-muted)]"
                                placeholder="gpt-4.1-mini"
                                onChange={(e) => setModelId(e.target.value)}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-[12px] text-[color:var(--sf-text-2)]">
                                Label
                              </span>
                              <input
                                value={modelLabel}
                                className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-[color:var(--sf-muted)]"
                                placeholder="OpenAI reasoning"
                                onChange={(e) => setModelLabel(e.target.value)}
                              />
                            </label>
                            <button
                              type="button"
                              className="w-full rounded-2xl border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.86),rgba(127,147,255,0.82))] px-4 py-3 text-[13px] text-white transition-all duration-200 hover:brightness-110"
                              onClick={async () => {
                                if (!modelProviderId || !modelId.trim()) return;
                                try {
                                  const nextState = await window.electronAPI?.saveModel?.({
                                    providerId: modelProviderId,
                                    modelId: modelId.trim(),
                                    label: modelLabel.trim() || modelId.trim(),
                                  });
                                  if (nextState) setDesktopState(nextState);
                                  setModelId('');
                                  setModelLabel('');
                                } catch (e) {
                                  reportError('Save model failed', e);
                                }
                              }}
                            >
                              Save model
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* --- Extension Diagnostics section --- */}
                <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
                  <div className="text-[13px] font-medium text-white">Extension Diagnostics</div>
                  <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4">
                          <div className="text-[12px] text-[color:var(--sf-muted)]">Connection</div>
                          <div className="mt-2 flex items-center gap-2">
                            <div className={`h-2.5 w-2.5 rounded-full ${statusTone}`} />
                            <div className="text-[18px] text-white">
                              {desktopState.extension.connected ? 'Connected' : 'Idle'}
                            </div>
                          </div>
                        </div>
                        <div className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4">
                          <div className="text-[12px] text-[color:var(--sf-muted)]">Clients</div>
                          <div className="mt-2 text-[18px] text-white">
                            {desktopState.extension.clients}
                          </div>
                        </div>
                        <div className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4">
                          <div className="text-[12px] text-[color:var(--sf-muted)]">Last site</div>
                          <div className="mt-2 text-[18px] text-white">
                            {desktopState.extension.lastSite?.toUpperCase() ?? 'None'}
                          </div>
                        </div>
                        <div className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4">
                          <div className="text-[12px] text-[color:var(--sf-muted)]">Last seen</div>
                          <div className="mt-2 text-[18px] text-white">
                            {formatTimestamp(desktopState.extension.lastSeenAt)}
                          </div>
                        </div>
                      </div>
                      {desktopState.extension.lastError ? (
                        <div className="mt-4 rounded-2xl border border-rose-200/18 bg-rose-300/10 px-4 py-3 text-[12px] text-[color:var(--sf-text)]">
                          {desktopState.extension.lastError}
                        </div>
                      ) : null}
                    </div>

                    <DataSection
                      onNotice={(message) => setUserError(message)}
                      onError={reportError}
                    />

                    <div className="rounded-[20px] border border-white/10 bg-white/[0.04] p-5">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--sf-muted)]">
                        Setup instructions
                      </div>
                      <ol className="mt-4 space-y-3 text-[13px] leading-relaxed text-[color:var(--sf-text-2)]">
                        <li>
                          1. Keep this desktop app running so it can register the extension bridge
                          and accept the local connection.
                        </li>
                        <li>
                          2. Build the extension (npm run build:extension) and load
                          apps/extension/dist/chrome-mv3 via chrome://extensions with Developer mode
                          enabled.
                        </li>
                        <li>
                          3. Open a conversation on ChatGPT, Claude or Gemini. Those three sites are
                          the only ones SideFlow reads.
                        </li>
                        <li>
                          4. Open SideFlow chat from the orb or with {shortcutLabel} (see SideFlow
                          chat access above).
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}
