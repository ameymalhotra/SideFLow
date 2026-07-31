import { Orbit, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MainAppSidebar } from './components/manager/MainAppSidebar';
import { Onboarding } from './components/manager/Onboarding';
import type { SiteFilter } from './components/manager/SiteFilterTabs';
import { ChatsTab } from './components/manager/tabs/ChatsTab';
import { HomeTab } from './components/manager/tabs/HomeTab';
import { SettingsTab } from './components/manager/tabs/SettingsTab';
import type { TabId } from './components/manager/types';
import { Button } from './components/ui';
import { DEFAULT_DESKTOP_STATE } from './lib/desktop-defaults';
import { formatAccelerator } from './lib/format';

type SelectedDetail = { kind: 'synced' | 'sideflow'; id: string | null };

/**
 * The manager window shell: state, IPC wiring, the alert band, and the tab
 * dispatch. Everything a tab renders now lives in that tab.
 *
 * This file used to be the whole window — 1200 lines with Settings alone
 * accounting for ~300 of inlined JSX, which is why every option ended up in one
 * flat list: there was nowhere to put a group.
 */
export default function ManagerApp() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [chatMode, setChatMode] = useState<'synced' | 'sideflow'>('synced');
  const [siteFilter, setSiteFilter] = useState<SiteFilter>('all');
  const [desktopState, setDesktopState] = useState<DesktopState>(DEFAULT_DESKTOP_STATE);
  const [selectedDetail, setSelectedDetail] = useState<SelectedDetail>({
    kind: 'synced',
    id: null,
  });
  // Lifted so the provider list's pencil can preselect the form beside it.
  const [providerId, setProviderId] = useState('openai');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [userError, setUserError] = useState<string | null>(null);

  const reportError = useCallback((label: string, err: unknown) => {
    console.error(label, err);
    setUserError(`${label}: ${err instanceof Error ? err.message : String(err)}`);
  }, []);

  const visibleConversations = useMemo(
    () =>
      siteFilter === 'all'
        ? desktopState.conversations
        : desktopState.conversations.filter((c) => c.site === siteFilter),
    [desktopState.conversations, siteFilter],
  );

  const visibleSideflowChats = useMemo(
    () =>
      siteFilter === 'all'
        ? desktopState.sideflowChats
        : desktopState.sideflowChats.filter((c) => c.sourceSite === siteFilter),
    [desktopState.sideflowChats, siteFilter],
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

  const shortcutLabel = formatAccelerator(
    desktopState.runtime?.shortcut.accelerator ?? desktopState.preferences?.toggleShortcut,
  );

  const launchOrbButtonLabel =
    desktopState.preferences?.showFloatingOrb !== false ? 'Focus orb' : 'Open chat';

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
  }, [setupComplete, setupChecklistDismissed, reportError]);

  const dismissSetupChecklist = useCallback(() => {
    window.electronAPI
      ?.setPreferences?.({ setupChecklistDismissed: true })
      .then(setDesktopState)
      .catch((err) => reportError('Failed to update setup checklist', err));
  }, [reportError]);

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
    <div className="relative h-screen overflow-hidden bg-surface-0 font-sans text-text-primary">
      <span className="sf-grain" aria-hidden />

      <div className="relative mx-auto flex h-full max-w-[1440px] flex-col gap-block px-block py-block">
        <header className="flex shrink-0 items-center justify-between gap-block rounded-card border border-border bg-surface-2 px-panel py-group">
          <div className="flex min-w-0 flex-col gap-hug">
            <span className="font-mono text-caps uppercase text-text-muted">SideFlow desktop</span>
            <span className="max-w-[80ch] text-label leading-[18px] text-text-secondary">
              Providers, keys, synced chats and extension health. The orb stays a separate overlay
              for chat.
            </span>
          </div>
          <Button variant="primary" onClick={() => void window.electronAPI?.launchOrb?.()}>
            <Orbit size={13} strokeWidth={2.25} />
            {launchOrbButtonLabel}
          </Button>
        </header>

        <Alerts
          desktopState={desktopState}
          userError={userError}
          dismissUserError={() => setUserError(null)}
        />

        <div className="grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)] gap-block">
          <MainAppSidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            desktopState={desktopState}
          />

          <main className="min-h-0 overflow-hidden rounded-card border border-border bg-surface-1 p-panel">
            {activeTab === 'home' ? (
              <HomeTab
                desktopState={desktopState}
                setActiveTab={setActiveTab}
                launchOrbButtonLabel={launchOrbButtonLabel}
                setupChecks={setupChecks}
                setupChecklistDismissed={setupChecklistDismissed}
                dismissSetupChecklist={dismissSetupChecklist}
              />
            ) : null}

            {activeTab === 'chats' ? (
              <ChatsTab
                desktopState={desktopState}
                setDesktopState={setDesktopState}
                reportError={reportError}
                chatMode={chatMode}
                setChatMode={setChatMode}
                siteFilter={siteFilter}
                setSiteFilter={setSiteFilter}
                selectedDetail={selectedDetail}
                setSelectedDetail={setSelectedDetail}
              />
            ) : null}

            {activeTab === 'settings' ? (
              <SettingsTab
                desktopState={desktopState}
                setDesktopState={setDesktopState}
                reportError={reportError}
                setNotice={setUserError}
                providerId={providerId}
                setProviderId={setProviderId}
                baseUrl={apiBaseUrl}
                setBaseUrl={setApiBaseUrl}
              />
            ) : null}
          </main>
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-pair px-hair">
          <span className="font-mono text-mono-sm text-text-muted">
            {shortcutLabel} toggles the chat
          </span>
          <span className="font-mono text-mono-sm text-text-muted">local-only · no telemetry</span>
        </footer>
      </div>
    </div>
  );
}

/**
 * Runtime problems the user cannot otherwise see. Each of these used to fail
 * with nothing but a console warning, leaving a feature dead while the UI
 * looked fine.
 */
function Alerts({
  desktopState,
  userError,
  dismissUserError,
}: {
  desktopState: DesktopState;
  userError: string | null;
  dismissUserError: () => void;
}) {
  const keychainBroken = desktopState.runtime && !desktopState.runtime.secureStorage.available;
  const nativeMessagingBroken =
    desktopState.runtime?.nativeMessaging &&
    !desktopState.runtime.nativeMessaging.ok &&
    desktopState.runtime.nativeMessaging.errors.length > 0;
  const shortcutBroken =
    desktopState.runtime?.shortcut && !desktopState.runtime.shortcut.registered;

  if (!userError && !keychainBroken && !nativeMessagingBroken && !shortcutBroken) return null;

  return (
    <div className="flex shrink-0 flex-col gap-pair">
      {userError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-group rounded-field border border-danger-border bg-danger-quietBg px-group py-pair"
        >
          <span className="min-w-0 flex-1 text-label leading-[18px] text-danger-hover">
            {userError}
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            className="grid h-[20px] w-[20px] shrink-0 place-items-center rounded-dot border border-transparent text-text-muted outline-none transition-colors duration-tint ease-linear hover:bg-surface-3 hover:text-text-primary focus-visible:border-accent"
            onClick={dismissUserError}
          >
            <X size={12} strokeWidth={2.25} />
          </button>
        </div>
      ) : null}

      {keychainBroken ? (
        <div
          role="alert"
          className="flex flex-col gap-hair rounded-field border border-danger-border bg-danger-quietBg px-group py-pair"
        >
          <span className="text-strong text-danger-hover">Your OS keychain is unavailable</span>
          <span className="text-label leading-[18px] text-text-secondary">
            SideFlow encrypts API keys with your system keychain and will not store them in
            plaintext, so keys cannot be saved right now.
            {desktopState.runtime?.secureStorage.backend
              ? ` Detected backend: ${desktopState.runtime.secureStorage.backend}.`
              : ''}{' '}
            On Linux this usually means no keyring daemon is running — installing gnome-keyring or
            kwallet fixes it.
          </span>
        </div>
      ) : null}

      {nativeMessagingBroken ? (
        <div
          role="alert"
          className="flex flex-col gap-hair rounded-field border border-danger-border bg-danger-quietBg px-group py-pair"
        >
          <span className="text-strong text-warning">The browser extension cannot connect</span>
          <span className="text-label leading-[18px] text-text-secondary">
            SideFlow could not register its native messaging host, so the extension will never reach
            the desktop app.
          </span>
          <ul className="m-0 flex list-disc flex-col gap-hair pl-block font-mono text-mono-sm text-text-muted">
            {desktopState.runtime?.nativeMessaging.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {shortcutBroken ? (
        <div
          role="alert"
          className="rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label leading-[18px] text-text-secondary"
        >
          <span className="text-warning">
            {formatAccelerator(desktopState.runtime?.shortcut.accelerator)}
          </span>{' '}
          could not be registered — another application already owns it. Choose a different shortcut
          below.
        </div>
      ) : null}
    </div>
  );
}
