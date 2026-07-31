import { useState } from 'react';
import { Button } from '../../ui';
import { Mono, SettingsGroup } from '../SettingsSection';

interface Props {
  onNotice: (message: string) => void;
  onError: (label: string, err: unknown) => void;
}

/**
 * Where your data lives, and how to get it out or delete it.
 *
 * The unencrypted-transcript disclosure is deliberately in the UI rather than
 * only in docs/privacy.md: it is the one thing a user is most likely to assume
 * the other way round, and the place they will act on it is here.
 */
export function DataSection({ onNotice, onError }: Props) {
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      onError(`${name} failed`, e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SettingsGroup label="Where it lives">
        <p className="m-0 max-w-[80ch] text-label leading-[18px] text-text-secondary">
          Everything SideFlow stores is on this machine. Conversation transcripts are saved{' '}
          <span className="text-text-primary">unencrypted</span> in <Mono>desktop-state.json</Mono>,
          protected by file permissions only. API keys are different — those are encrypted with your
          OS keychain and are never included in an export.
        </p>
        <div className="flex flex-wrap gap-pair">
          <Button
            variant="secondary"
            onClick={() => void window.electronAPI?.openUserDataFolder?.()}
          >
            Open data folder
          </Button>
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() =>
              run('Export', async () => {
                const res = await window.electronAPI?.exportData?.(true);
                if (res?.ok) onNotice(`Exported to ${res.path}`);
              })
            }
          >
            Export everything
          </Button>
          {/* The one people actually attach to a bug report. */}
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() =>
              run('Export', async () => {
                const res = await window.electronAPI?.exportData?.(false);
                if (res?.ok) onNotice(`Exported settings to ${res.path}`);
              })
            }
          >
            Export settings only
          </Button>
        </div>
      </SettingsGroup>

      <SettingsGroup label="Danger zone" hint="— not reversible">
        <div className="flex flex-col gap-pair rounded-field border border-danger-border bg-danger-quietBg p-group">
          <p className="m-0 max-w-[80ch] text-label leading-[18px] text-text-secondary">
            Clearing removes every conversation, setting and stored API key, then restarts SideFlow
            into first-run setup. Export first if you want a copy.
          </p>
          <div className="flex flex-wrap gap-pair">
            <Button
              variant="destructive"
              disabled={busy !== null}
              onClick={() =>
                run('Clear all data', async () => {
                  // Confirmation lives in the main process, where it cannot be
                  // bypassed, and the app restarts itself on success.
                  await window.electronAPI?.clearAllData?.();
                })
              }
            >
              Clear all data
            </Button>
            <Button
              variant="ghost"
              disabled={busy !== null}
              onClick={() =>
                run('Replay setup', async () => {
                  await window.electronAPI?.resetOnboarding?.();
                })
              }
            >
              Replay setup
            </Button>
          </div>
        </div>
      </SettingsGroup>
    </>
  );
}
