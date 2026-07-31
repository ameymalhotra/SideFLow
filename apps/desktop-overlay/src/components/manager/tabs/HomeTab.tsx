import { Orbit, Settings as SettingsIcon, X } from 'lucide-react';
import { formatTimestamp } from '../../../lib/format';
import { Button, Card, StatusDot } from '../../ui';
import { extensionTone } from '../ExtensionDiagnostics';
import type { TabId } from '../types';

interface Props {
  desktopState: DesktopState;
  setActiveTab: (id: TabId) => void;
  launchOrbButtonLabel: string;
  setupChecks: { extensionConnected: boolean; hasProviderKey: boolean; hasModel: boolean };
  setupChecklistDismissed: boolean;
  dismissSetupChecklist: () => void;
}

function StatCard({
  label,
  value,
  detail,
  dot,
}: {
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  dot?: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-col gap-hug">
        <div className="flex items-center gap-pair">
          {dot}
          <span className="font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
            {label}
          </span>
        </div>
        <span className="truncate text-heading text-text-primary">{value}</span>
        <span className="text-label leading-[18px] text-text-secondary">{detail}</span>
      </div>
    </Card>
  );
}

export function HomeTab({
  desktopState,
  setActiveTab,
  launchOrbButtonLabel,
  setupChecks,
  setupChecklistDismissed,
  dismissSetupChecklist,
}: Props) {
  const activeModel =
    desktopState.connectedModels.find((m) => m.id === desktopState.selectedModelId) ??
    desktopState.connectedModels[0] ??
    null;
  const lastSideflowChat = desktopState.sideflowChats[0] ?? null;

  const steps = [
    { done: setupChecks.hasProviderKey, label: 'Add a provider API key', goto: true },
    { done: setupChecks.hasModel, label: 'Connect a model', goto: true },
    { done: setupChecks.extensionConnected, label: 'Connect the browser extension', goto: false },
  ];

  return (
    <div className="sf-scrollbar flex h-full flex-col gap-section overflow-y-auto pr-hair">
      <section className="flex flex-col gap-block">
        <div className="flex flex-col gap-hug">
          <span className="font-mono text-caps uppercase text-text-muted">Dashboard</span>
          <h2 className="m-0 text-title text-text-primary">Overview</h2>
        </div>

        <div className="grid gap-group md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="extension"
            dot={<StatusDot tone={extensionTone(desktopState.extension)} />}
            value={desktopState.extension.connected ? 'Connected' : 'Disconnected'}
            detail={`Last seen ${formatTimestamp(desktopState.extension.lastSeenAt)}`}
          />
          <StatCard
            label="active model"
            value={activeModel ? activeModel.label : 'None'}
            detail={
              activeModel ? (
                (activeModel.providerLabel ?? activeModel.providerId ?? 'Provider')
              ) : (
                <button
                  type="button"
                  className="text-accent outline-none transition-colors duration-tint ease-linear hover:text-accent-hover focus-visible:text-accent-hover"
                  onClick={() => setActiveTab('settings')}
                >
                  Configure in Settings
                </button>
              )
            }
          />
          <StatCard
            label="synced chats"
            value={desktopState.conversations.length}
            detail={
              desktopState.conversations.length > 0
                ? `Latest: ${desktopState.conversations[0]?.site.toUpperCase()}`
                : 'No conversations synced yet'
            }
          />
          <StatCard
            label="recent activity"
            value={lastSideflowChat ? lastSideflowChat.title : 'No activity yet'}
            detail={
              lastSideflowChat
                ? formatTimestamp(lastSideflowChat.updatedAt)
                : 'Ask something from the orb to get started'
            }
          />
        </div>

        <div className="flex items-center gap-pair">
          <Button variant="primary" onClick={() => void window.electronAPI?.launchOrb?.()}>
            <Orbit size={13} strokeWidth={2.25} />
            {launchOrbButtonLabel}
          </Button>
          <Button variant="secondary" onClick={() => setActiveTab('settings')}>
            <SettingsIcon size={13} strokeWidth={2.25} />
            Open settings
          </Button>
        </div>
      </section>

      {/* Setup checklist (first-time setup only; dismissed once complete) */}
      {!setupChecklistDismissed ? (
        <section className="flex flex-col gap-block">
          <Card>
            <div className="flex items-start justify-between gap-group">
              <div className="flex flex-col gap-hug">
                <span className="text-strong text-text-primary">Finish setup</span>
                <span className="text-label text-text-secondary">
                  {steps.filter((s) => s.done).length} of {steps.length}
                </span>
              </div>
              <button
                type="button"
                onClick={dismissSetupChecklist}
                aria-label="Dismiss setup checklist"
                className="grid h-[20px] w-[20px] place-items-center rounded-dot border border-transparent text-text-muted outline-none transition-colors duration-tint ease-linear hover:bg-surface-3 hover:text-text-primary focus-visible:border-accent"
              >
                <X size={12} strokeWidth={2.25} />
              </button>
            </div>

            <div className="mt-block flex flex-col gap-hair">
              {steps.map((step, i) => (
                <div
                  key={step.label}
                  className={`flex h-row items-center gap-pair ${
                    i < steps.length - 1 ? 'border-b border-border-subtle' : ''
                  }`}
                >
                  <span
                    className={`w-[14px] shrink-0 font-mono text-mono-sm ${
                      step.done ? 'text-success' : 'text-text-muted'
                    }`}
                  >
                    {step.done ? '✓' : i + 1}
                  </span>
                  <span
                    className={`flex-1 text-label ${
                      step.done ? 'text-text-muted line-through' : 'text-text-primary'
                    }`}
                  >
                    {step.label}
                  </span>
                  {!step.done && step.goto ? (
                    <button
                      type="button"
                      className="font-mono text-mono-sm text-accent outline-none transition-colors duration-tint ease-linear hover:text-accent-hover focus-visible:text-accent-hover"
                      onClick={() => setActiveTab('settings')}
                    >
                      settings →
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
