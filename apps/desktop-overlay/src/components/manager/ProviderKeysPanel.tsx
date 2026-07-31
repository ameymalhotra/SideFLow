import { Pencil, Trash2 } from 'lucide-react';
import { cn, StatusDot, type StatusTone } from '../ui';
import { ProviderKeyForm } from './ProviderKeyForm';
import { SettingsGroup } from './SettingsSection';

interface Props {
  desktopState: DesktopState;
  setDesktopState: (state: DesktopState) => void;
  onSaveFailure: (message: string) => void;
  reportError: (label: string, err: unknown) => void;
  providerId: string;
  setProviderId: (id: string) => void;
  baseUrl: string;
  setBaseUrl: (url: string) => void;
}

const ICON_BUTTON = cn(
  'grid h-md w-md shrink-0 place-items-center rounded-control border border-border',
  'bg-surface-3 text-text-muted outline-none transition-colors duration-tint ease-linear',
  'hover:border-border-strong hover:text-text-primary focus-visible:border-accent',
);

/**
 * Keys and where they live. The reference presents this as a table — provider,
 * key, status — rather than a stack of cards, because the question being asked
 * is "which of these is set up", and a table answers it in one pass.
 */
export function ProviderKeysPanel({
  desktopState,
  setDesktopState,
  onSaveFailure,
  reportError,
  providerId,
  setProviderId,
  baseUrl,
  setBaseUrl,
}: Props) {
  return (
    <div className="grid gap-block lg:grid-cols-[minmax(0,1fr)_320px]">
      <SettingsGroup label="Keys" hint="— stored in your OS keychain, never written to disk">
        <div className="overflow-hidden rounded-field border border-border">
          <div className="flex h-xs items-center gap-pair border-b border-border bg-surface-1 px-group">
            <span className="flex-1 font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
              provider
            </span>
            <span className="w-[132px] font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
              status
            </span>
            <span className="w-[72px]" />
          </div>

          {desktopState.providerCatalog.map((provider, i) => {
            const configured = desktopState.providers.find((item) => item.id === provider.id);
            const keychainFailed = configured?.status === 'secure_storage_unavailable';
            const tone: StatusTone = keychainFailed
              ? 'error'
              : configured?.keyConfigured
                ? 'ok'
                : provider.needsKey
                  ? 'off'
                  : 'idle';
            const status = keychainFailed
              ? 'Keychain unavailable'
              : configured?.keyConfigured
                ? 'Configured'
                : provider.needsKey
                  ? 'No key'
                  : 'Key optional';

            return (
              <div
                key={provider.id}
                className={cn(
                  'flex items-center gap-pair px-group py-row',
                  'transition-colors duration-tint ease-linear hover:bg-surface-3',
                  i < desktopState.providerCatalog.length - 1 && 'border-b border-border-subtle',
                )}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-hair">
                  <div className="flex items-center gap-pair">
                    <StatusDot tone={tone} />
                    <span className="truncate text-label text-text-primary">{provider.label}</span>
                  </div>
                  {/* The stored base URL used to be invisible and uneditable
                      once saved, which made a wrong one impossible to
                      diagnose. */}
                  {configured?.apiBaseUrl ? (
                    <span className="truncate pl-group font-mono text-mono-sm text-text-muted">
                      {configured.apiBaseUrl}
                    </span>
                  ) : null}
                </div>

                <span
                  className={cn(
                    'w-[132px] shrink-0 text-label',
                    keychainFailed ? 'text-danger-hover' : 'text-text-secondary',
                  )}
                >
                  {status}
                </span>

                <div className="flex w-[72px] shrink-0 items-center justify-end gap-pair">
                  <button
                    type="button"
                    title="Edit base URL"
                    aria-label={`Edit ${provider.label} base URL`}
                    className={ICON_BUTTON}
                    onClick={() => {
                      setProviderId(provider.id);
                      setBaseUrl(configured?.apiBaseUrl ?? '');
                    }}
                  >
                    <Pencil size={12} strokeWidth={2.25} />
                  </button>
                  {configured?.keyConfigured ? (
                    <button
                      type="button"
                      title="Remove key"
                      aria-label={`Remove ${provider.label} key`}
                      className={cn(ICON_BUTTON, 'hover:border-danger hover:text-danger')}
                      onClick={async () => {
                        try {
                          const nextState = await window.electronAPI?.removeApiKey?.(provider.id);
                          if (nextState) setDesktopState(nextState);
                        } catch (e) {
                          reportError('Remove API key failed', e);
                        }
                      }}
                    >
                      <Trash2 size={12} strokeWidth={2.25} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </SettingsGroup>

      <SettingsGroup label="Add a key">
        <div className="rounded-field border border-border bg-surface-1 p-group">
          <ProviderKeyForm
            providerCatalog={desktopState.providerCatalog}
            setDesktopState={setDesktopState}
            onSaveFailure={onSaveFailure}
            reportError={reportError}
            providerId={providerId}
            setProviderId={setProviderId}
            baseUrl={baseUrl}
            setBaseUrl={setBaseUrl}
          />
        </div>
      </SettingsGroup>
    </div>
  );
}
