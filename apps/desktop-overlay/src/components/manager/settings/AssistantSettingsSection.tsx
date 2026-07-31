import { useEffect, useState } from 'react';
import { cn, Input } from '../../ui';
import { Mono, SettingRow, SettingsGroup, SettingsSection } from '../SettingsSection';

interface Props {
  settings: AssistantSettings;
  onChange: (patch: DeepPartial<AssistantSettings>) => void;
}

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
    <SettingsSection
      title="Assistant"
      description="How SideFlow answers. These apply to every follow-up, on every provider."
    >
      <SettingsGroup label="System prompt">
        <div className="flex items-center justify-between gap-group">
          <span className="text-label text-text-secondary">
            {isCustom ? 'Your prompt replaces the built-in one.' : "SideFlow's built-in prompt."}
          </span>
          <div className="flex shrink-0 gap-hair rounded-control border border-border bg-surface-1 p-[2px]">
            {(['default', 'custom'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={settings.systemPrompt.mode === mode}
                className={cn(
                  'rounded-dot px-pair py-hug text-label capitalize outline-none',
                  'transition-colors duration-tint ease-linear focus-visible:text-text-primary',
                  settings.systemPrompt.mode === mode
                    ? 'bg-surface-3 font-[560] text-text-primary'
                    : 'text-text-secondary hover:text-text-primary',
                )}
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
              className={cn(
                'min-h-[160px] w-full resize-y rounded-field border px-[10px] py-pair',
                'font-mono text-mono leading-[18px] outline-none transition-colors duration-tint ease-linear',
                'bg-surface-1 border-border text-text-primary caret-accent',
                'placeholder:text-[color:var(--sf-input-placeholder)]',
                'hover:border-border-strong focus:border-accent',
              )}
              value={draftPrompt}
              maxLength={MAX_PROMPT_CHARS}
              spellCheck={false}
              placeholder="You are a concise research assistant…"
              onChange={(e) => setDraftPrompt(e.target.value)}
              onBlur={() => onChange({ systemPrompt: { custom: draftPrompt } })}
            />
            <p className="m-0 text-label leading-[18px] text-text-secondary">
              Use <Mono>{'{{conversation}}'}</Mono> to place the captured transcript. If you leave
              it out, the transcript is appended — the captured conversation is always included,
              because without it SideFlow has nothing to work from.
              <span className="ml-hug font-mono text-mono-sm text-text-muted">
                {draftPrompt.length}/{MAX_PROMPT_CHARS}
              </span>
            </p>
          </>
        ) : (
          <p className="m-0 text-label leading-[18px] text-text-secondary">
            Ground answers in the captured conversation, stay concise, and flag anything in it that
            looks wrong.
          </p>
        )}
      </SettingsGroup>

      <SettingRow
        label="Temperature"
        description="Lower is more focused, higher more varied. Ignored by reasoning models such as the o-series, which reject the setting outright."
        control={
          <div className="flex w-[220px] items-center gap-pair">
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={settings.temperature}
              aria-label="Temperature"
              className="h-[2px] flex-1 cursor-pointer appearance-none rounded-full bg-border accent-accent"
              onChange={(e) => onChange({ temperature: Number(e.target.value) })}
            />
            <span className="w-[36px] shrink-0 text-right font-mono text-mono-sm text-text-secondary">
              {settings.temperature.toFixed(2)}
            </span>
          </div>
        }
      />

      <SettingRow
        label="Captured messages sent"
        description="The most recent N messages from the browser chat. 5–200."
        control={
          <Input
            type="number"
            min={5}
            max={200}
            className="w-[120px]"
            value={settings.context.maxScrapedMessages}
            onChange={(e) => onChange({ context: { maxScrapedMessages: Number(e.target.value) } })}
          />
        }
      />

      <SettingRow
        label="Follow-up turns remembered"
        description="How much of this SideFlow thread is replayed each turn. 1–50. Larger costs more per question."
        control={
          <Input
            type="number"
            min={1}
            max={50}
            className="w-[120px]"
            value={settings.context.maxSideflowTurns}
            onChange={(e) => onChange({ context: { maxSideflowTurns: Number(e.target.value) } })}
          />
        }
      />
    </SettingsSection>
  );
}
