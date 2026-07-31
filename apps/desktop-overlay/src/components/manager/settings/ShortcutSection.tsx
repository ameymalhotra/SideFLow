import { useState } from 'react';
import { acceleratorFromEvent } from '../../../lib/accelerator';
import { formatAccelerator } from '../../../lib/format';
import { Button, cn } from '../../ui';
import { SettingRow } from '../SettingsSection';

interface Props {
  accelerator: string;
  runtime: RuntimeStatus | undefined;
  onChange: (accelerator: string) => void;
}

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';

export function ShortcutSection({ accelerator, runtime, onChange }: Props) {
  const [recording, setRecording] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const registered = runtime?.shortcut.registered ?? true;
  const shown = pending ?? accelerator;

  return (
    <div className="flex flex-col gap-pair">
      <SettingRow
        label="Keyboard shortcut"
        description={
          recording
            ? (hint ?? 'Hold at least one modifier. Esc cancels.')
            : 'Shows and hides the SideFlow chat from anywhere.'
        }
        control={
          <div className="flex items-center gap-pair">
            <button
              type="button"
              className={cn(
                'h-md min-w-[180px] rounded-field border px-[10px] text-left font-mono text-mono',
                'outline-none transition-colors duration-tint ease-linear',
                recording
                  ? 'border-accent bg-surface-2 text-text-primary'
                  : 'border-border bg-surface-1 text-text-primary hover:border-border-strong focus-visible:border-accent',
              )}
              onClick={() => {
                setRecording(true);
                setPending(null);
              }}
              onBlur={() => setRecording(false)}
              onKeyDown={(e) => {
                if (!recording) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === 'Escape') {
                  setRecording(false);
                  return;
                }
                const next = acceleratorFromEvent(e);
                if (!next) {
                  // Modifier-only, or a key Electron has no token for. Say so
                  // rather than appearing to ignore the keypress.
                  setHint('That combination needs a modifier and a regular key.');
                  return;
                }
                setHint(null);
                setPending(next);
                setRecording(false);
                onChange(next);
              }}
            >
              {recording ? 'Press a combination…' : formatAccelerator(shown)}
            </button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setPending(null);
                onChange(DEFAULT_SHORTCUT);
              }}
            >
              Reset
            </Button>
          </div>
        }
      />

      {/* Registration genuinely fails when another app owns the combination. It
          used to fail with only a console warning while the UI kept advertising
          the shortcut as working. */}
      {!registered ? (
        <p className="m-0 rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label leading-[18px] text-text-secondary">
          <span className="text-warning">{formatAccelerator(runtime?.shortcut.accelerator)}</span>{' '}
          could not be registered — another application already owns it. Pick a different
          combination.
        </p>
      ) : null}
    </div>
  );
}
