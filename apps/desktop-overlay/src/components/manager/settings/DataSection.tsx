import { useState } from 'react';

interface Props {
  onNotice: (message: string) => void;
  onError: (label: string, err: unknown) => void;
}

const button =
  'rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-[12px] text-white hover:bg-white/10';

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
    <div className="rounded-[24px] border border-white/10 bg-white/[0.04] p-5">
      <div className="text-[13px] font-medium text-white">Your data</div>

      <p className="mt-2 max-w-[80ch] text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
        Everything SideFlow stores is on this machine. Conversation transcripts are saved{' '}
        <strong className="text-white">unencrypted</strong> in{' '}
        <code className="rounded bg-black/30 px-1 font-mono">desktop-state.json</code>, protected by
        file permissions only. API keys are different — those are encrypted with your OS keychain
        and are never included in an export.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          onClick={() => void window.electronAPI?.openUserDataFolder?.()}
        >
          Open data folder
        </button>
        <button
          type="button"
          className={button}
          disabled={busy !== null}
          onClick={() =>
            run('Export', async () => {
              const res = await window.electronAPI?.exportData?.(true);
              if (res?.ok) onNotice(`Exported to ${res.path}`);
            })
          }
        >
          Export everything
        </button>
        {/* The one people actually attach to a bug report. */}
        <button
          type="button"
          className={button}
          disabled={busy !== null}
          onClick={() =>
            run('Export', async () => {
              const res = await window.electronAPI?.exportData?.(false);
              if (res?.ok) onNotice(`Exported settings to ${res.path}`);
            })
          }
        >
          Export settings only
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-rose-400/30 bg-rose-500/[0.07] p-4">
        <div className="text-[13px] font-medium text-rose-100">Danger zone</div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="rounded-xl border border-rose-300/35 bg-rose-500/15 px-3 py-2 text-[12px] text-rose-50 hover:bg-rose-500/25"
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
          </button>
          <button
            type="button"
            className={button}
            disabled={busy !== null}
            onClick={() =>
              run('Replay setup', async () => {
                await window.electronAPI?.resetOnboarding?.();
              })
            }
          >
            Replay setup
          </button>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-rose-100/70">
          Clearing removes every conversation, setting and stored API key, then restarts SideFlow
          into first-run setup. Export first if you want a copy.
        </p>
      </div>
    </div>
  );
}
