import { Trash2 } from 'lucide-react';
import { formatAccelerator } from '../../../lib/format';
import { Button, cn, StatusDot, Toggle } from '../../ui';
import { ExtensionDiagnostics } from '../ExtensionDiagnostics';
import { ModelConnectForm } from '../ModelConnectForm';
import { ProviderKeysPanel } from '../ProviderKeysPanel';
import { AdvancedDisclosure, SettingRow, SettingsGroup, SettingsSection } from '../SettingsSection';
import { AssistantSettingsSection } from '../settings/AssistantSettingsSection';
import { DataSection } from '../settings/DataSection';
import { ShortcutSection } from '../settings/ShortcutSection';

interface Props {
  desktopState: DesktopState;
  setDesktopState: (state: DesktopState) => void;
  reportError: (label: string, err: unknown) => void;
  setNotice: (message: string) => void;
  providerId: string;
  setProviderId: (id: string) => void;
  baseUrl: string;
  setBaseUrl: (url: string) => void;
}

/**
 * Settings, grouped.
 *
 * This was one flat list of every option in the app, in the order they happened
 * to be written. The reference groups by what a person came here to do — get set
 * up, change how the chat opens, tune the answers — and folds the rare and the
 * destructive away behind a disclosure so they stop competing with the rest.
 *
 * Sections are separated by `gap-section` (56px) and their contents by
 * `gap-block` (20px). Both are deliberately off the 8pt grid: 48 read as another
 * block, and 24 read as loose.
 */
export function SettingsTab({
  desktopState,
  setDesktopState,
  reportError,
  setNotice,
  providerId,
  setProviderId,
  baseUrl,
  setBaseUrl,
}: Props) {
  const shortcutLabel = formatAccelerator(
    desktopState.runtime?.shortcut.accelerator ?? desktopState.preferences?.toggleShortcut,
  );
  const orbVisible = desktopState.preferences?.showFloatingOrb !== false;

  const setShowFloatingOrb = async (showFloatingOrb: boolean) => {
    try {
      const next = await window.electronAPI?.setPreferences?.({ showFloatingOrb });
      if (next) setDesktopState(next);
    } catch (e) {
      reportError('Update preferences failed', e);
    }
  };

  return (
    <div className="sf-scrollbar flex h-full flex-col gap-section overflow-y-auto pr-hair">
      <div className="flex flex-col gap-hug">
        <span className="font-mono text-caps uppercase text-text-muted">Configuration</span>
        <h2 className="m-0 text-title text-text-primary">Settings</h2>
      </div>

      {/* ---- Providers & models --------------------------------------- */}
      <SettingsSection
        title="Providers"
        description="Keys are encrypted with your OS keychain and never written to disk or included in an export. The selected model answers every follow-up unless a thread overrides it."
      >
        <ProviderKeysPanel
          desktopState={desktopState}
          setDesktopState={setDesktopState}
          onSaveFailure={setNotice}
          reportError={reportError}
          providerId={providerId}
          setProviderId={setProviderId}
          baseUrl={baseUrl}
          setBaseUrl={setBaseUrl}
        />

        <div className="grid gap-block lg:grid-cols-[minmax(0,1fr)_320px]">
          <SettingsGroup label="Connected models">
            <ModelList
              desktopState={desktopState}
              setDesktopState={setDesktopState}
              reportError={reportError}
            />
          </SettingsGroup>
          <SettingsGroup label="Connect a model">
            <div className="rounded-field border border-border bg-surface-1 p-group">
              <ModelConnectForm
                desktopState={desktopState}
                setDesktopState={setDesktopState}
                reportError={reportError}
              />
            </div>
          </SettingsGroup>
        </div>
      </SettingsSection>

      {/* ---- Chat access ---------------------------------------------- */}
      <SettingsSection
        title="Chat access"
        description={`How you open the on-screen chat. ${shortcutLabel} toggles the panel from anywhere.`}
      >
        {/* One boolean, so one switch. This was a pair of mutually exclusive
            radios; a Toggle maps to `showFloatingOrb` directly and keeps the
            same two setPreferences calls behind it. */}
        <SettingRow
          label="Show the floating orb"
          description={
            orbVisible
              ? `The orb stays on screen. Click it or press ${shortcutLabel} to expand the chat.`
              : `The orb is hidden. Press ${shortcutLabel} to open or close the chat panel.`
          }
          control={
            <Toggle
              checked={orbVisible}
              onChange={(next) => void setShowFloatingOrb(next)}
              aria-label="Show the floating orb"
            />
          }
        />

        <ShortcutSection
          accelerator={
            desktopState.runtime?.shortcut.accelerator ?? desktopState.preferences.toggleShortcut
          }
          runtime={desktopState.runtime}
          onChange={(next) => {
            window.electronAPI
              ?.setShortcut?.(next)
              .then(setDesktopState)
              .catch((e) => reportError('Update shortcut failed', e));
          }}
        />
      </SettingsSection>

      {/* ---- Assistant ------------------------------------------------ */}
      <AssistantSettingsSection
        settings={desktopState.settings}
        onChange={(patch) => {
          window.electronAPI
            ?.setSettings?.(patch)
            .then(setDesktopState)
            .catch((e) => reportError('Update settings failed', e));
        }}
      />

      {/* ---- Diagnostics ---------------------------------------------- */}
      <SettingsSection
        title="Diagnostics"
        description="Live state of the browser bridge. Check here first when the orb stops answering."
      >
        <ExtensionDiagnostics desktopState={desktopState} shortcutLabel={shortcutLabel} />
      </SettingsSection>

      {/* ---- Advanced — rare and destructive, folded away -------------- */}
      <SettingsSection
        title="Advanced"
        description="Where your data lives, and how to get it out or remove it."
      >
        <AdvancedDisclosure label="Data & privacy">
          <DataSection onNotice={setNotice} onError={reportError} />
        </AdvancedDisclosure>
      </SettingsSection>
    </div>
  );
}

/** The connected-model table. Selection is the accent bar, never a fill. */
function ModelList({
  desktopState,
  setDesktopState,
  reportError,
}: Pick<Props, 'desktopState' | 'setDesktopState' | 'reportError'>) {
  if (desktopState.connectedModels.length === 0) {
    return (
      <div className="rounded-field border border-dashed border-border px-group py-block text-label leading-[18px] text-text-secondary">
        No models connected yet. Add one on the right.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-field border border-border">
      {desktopState.connectedModels.map((model, i) => {
        const active = model.id === desktopState.selectedModelId;
        return (
          <div
            key={model.id}
            className={cn(
              'relative flex items-center gap-pair px-group py-row',
              'transition-colors duration-tint ease-linear hover:bg-surface-3',
              i < desktopState.connectedModels.length - 1 && 'border-b border-border-subtle',
            )}
          >
            {active ? (
              <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-hair">
              <span className={cn('truncate text-label text-text-primary', active && 'font-[560]')}>
                {model.label}
              </span>
              <span className="truncate font-mono text-mono-sm text-text-muted">
                {(model.providerLabel ?? model.providerId) || 'Provider'} ·{' '}
                {model.modelId ?? model.id}
              </span>
            </div>

            {active ? (
              <span className="flex shrink-0 items-center gap-row text-label text-text-secondary">
                <StatusDot tone="ok" />
                Selected
              </span>
            ) : (
              <Button
                variant="secondary"
                onClick={() => window.electronAPI?.setSelectedModel?.(model.id)}
              >
                Use
              </Button>
            )}

            <button
              type="button"
              title="Remove model"
              aria-label={`Remove ${model.label}`}
              className={cn(
                'grid h-md w-md shrink-0 place-items-center rounded-control border border-border',
                'bg-surface-3 text-text-muted outline-none transition-colors duration-tint ease-linear',
                'hover:border-danger hover:text-danger focus-visible:border-accent',
              )}
              onClick={async () => {
                try {
                  const nextState = await window.electronAPI?.removeModel?.(model.id);
                  if (nextState) setDesktopState(nextState);
                } catch (e) {
                  reportError('Remove model failed', e);
                }
              }}
            >
              <Trash2 size={12} strokeWidth={2.25} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
