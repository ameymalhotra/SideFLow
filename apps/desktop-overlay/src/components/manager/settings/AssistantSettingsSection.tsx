import { useEffect, useState } from 'react';
import { Card, Input } from '../../ui';

interface Props {
  settings: AssistantSettings;
  onChange: (patch: DeepPartial<AssistantSettings>) => void;
}

const label = 'text-[13px] font-medium text-white';
const hint = 'mt-1 text-[12px] leading-relaxed text-[color:var(--sf-text-2)]';

/** Matches MAX_SYSTEM_PROMPT_CHARS in electron/desktop-state.js. */
const MAX_PROMPT_CHARS = 8000;

/**
 * Assistant behaviour: system prompt, temperature, and how much context is sent.
 *
 * Values are re-clamped in the main process on save and again on load, so this
 * only has to be a reasonable editor — it is not the enforcement point.
 */
export function AssistantSettingsSection({ settings, onChange }: Props) {
  const [draftPrompt, setDraftPrompt] = useState(settings.systemPrompt.custom);

  // Keep the textarea in step when the value changes elsewhere (an import, or
  // a reset), without fighting the user mid-edit.
  useEffect(() => {
    setDraftPrompt(settings.systemPrompt.custom);
  }, [settings.systemPrompt.custom]);

  const isCustom = settings.systemPrompt.mode === 'custom';

  return (
    <Card className="p-5">
      <div className={label}>Assistant</div>
      <p className={hint}>
        How SideFlow answers. These apply to every follow-up, on every provider.
      </p>

      {/* System prompt */}
      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <div className={label}>System prompt</div>
          <div className="flex gap-1 rounded-full border border-white/10 bg-white/[0.04] p-0.5">
            {(['default', 'custom'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`rounded-full px-3 py-1 text-[12px] capitalize transition-colors ${
                  settings.systemPrompt.mode === mode
                    ? 'bg-white/12 text-white'
                    : 'text-[color:var(--sf-text-2)] hover:text-white'
                }`}
                onClick={() => onChange({ systemPrompt: { mode } })}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {isCustom ? (
          <>
            <textarea
              className="mt-3 min-h-[160px] w-full rounded-sf-input border border-sf-border-soft bg-sf-surface-soft px-3 py-2.5 font-mono text-[12px] leading-relaxed text-sf-text outline-none transition-colors focus:border-sf-border-medium focus:ring-2 focus:ring-sf-accent-ring"
              value={draftPrompt}
              maxLength={MAX_PROMPT_CHARS}
              spellCheck={false}
              placeholder="You are a concise research assistant…"
              onChange={(e) => setDraftPrompt(e.target.value)}
              onBlur={() => onChange({ systemPrompt: { custom: draftPrompt } })}
            />
            <p className={hint}>
              Use <code className="rounded bg-black/30 px-1 font-mono">{'{{conversation}}'}</code>{' '}
              to place the captured transcript. If you leave it out, the transcript is appended —
              the captured conversation is always included, because without it SideFlow has nothing
              to work from.
              <span className="ml-1 text-[color:var(--sf-muted)]">
                {draftPrompt.length}/{MAX_PROMPT_CHARS}
              </span>
            </p>
          </>
        ) : (
          <p className={hint}>
            SideFlow's built-in prompt: ground answers in the captured conversation, stay concise,
            and flag anything in it that looks wrong.
          </p>
        )}
      </div>

      {/* Temperature */}
      <div className="mt-6">
        <div className="flex items-center justify-between">
          <div className={label}>Temperature</div>
          <span className="font-mono text-[12px] text-[color:var(--sf-text-2)]">
            {settings.temperature.toFixed(2)}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={settings.temperature}
          className="mt-2 w-full accent-[#79b6ff]"
          onChange={(e) => onChange({ temperature: Number(e.target.value) })}
        />
        <p className={hint}>
          Lower is more focused, higher more varied. Ignored by reasoning models such as the
          o-series, which reject the setting outright.
        </p>
      </div>

      {/* Context sizing */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <div className={label}>Captured messages sent</div>
          <Input
            type="number"
            min={5}
            max={200}
            className="mt-2"
            value={settings.context.maxScrapedMessages}
            onChange={(e) => onChange({ context: { maxScrapedMessages: Number(e.target.value) } })}
          />
          <p className={hint}>The most recent N messages from the browser chat. 5–200.</p>
        </div>
        <div>
          <div className={label}>Follow-up turns remembered</div>
          <Input
            type="number"
            min={1}
            max={50}
            className="mt-2"
            value={settings.context.maxSideflowTurns}
            onChange={(e) => onChange({ context: { maxSideflowTurns: Number(e.target.value) } })}
          />
          <p className={hint}>
            How much of this SideFlow thread is replayed each turn. 1–50. Larger costs more per
            question.
          </p>
        </div>
      </div>
    </Card>
  );
}
