import { useState } from 'react';
import { acceleratorFromEvent } from '../../../lib/accelerator';
import { formatAccelerator } from '../../../lib/format';
import { Card } from '../../ui';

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
    <Card className="p-5">
      <div className="text-[13px] font-medium text-white">Keyboard shortcut</div>
      <p className="mt-1 text-[12px] leading-relaxed text-[color:var(--sf-text-2)]">
        Shows and hides the SideFlow chat from anywhere.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={`min-w-[220px] rounded-xl border px-4 py-2.5 text-left font-mono text-[13px] transition-colors ${
            recording
              ? 'border-[#79b6ff]/50 bg-[#79b6ff]/10 text-white'
              : 'border-white/12 bg-black/25 text-white hover:border-white/25'
          }`}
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
              // Modifier-only, or a key Electron has no token for. Say so rather
              // than appearing to ignore the keypress.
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

        <button
          type="button"
          className="rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-[12px] text-[color:var(--sf-text-2)] hover:bg-white/10 hover:text-white"
          onClick={() => {
            setPending(null);
            onChange(DEFAULT_SHORTCUT);
          }}
        >
          Reset to default
        </button>
      </div>

      {recording ? (
        <p className="mt-2 text-[12px] text-[color:var(--sf-text-2)]">
          {hint ?? 'Hold at least one modifier. Esc cancels.'}
        </p>
      ) : null}

      {/* Registration genuinely fails when another app owns the combination.
          It used to fail with only a console warning while the UI kept
          advertising the shortcut as working. */}
      {!registered ? (
        <p className="mt-3 rounded-xl border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-100">
          {formatAccelerator(runtime?.shortcut.accelerator)} could not be registered — another
          application already owns it. Pick a different combination.
        </p>
      ) : null}
    </Card>
  );
}
