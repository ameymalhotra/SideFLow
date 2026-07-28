import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Cpu, RefreshCw, Search, Trash2 } from 'lucide-react';

interface OllamaModel {
  modelId: string;
  label: string;
  paramSize: string;
  family: string;
  size: number;
}

interface OllamaModelPickerProps {
  connectedModels: ConnectedModel[];
  selectedModelId: string | null;
  onStateChange: (state: DesktopState) => void;
  reportError: (label: string, err: unknown) => void;
}

/** Compact human size: "4.7 GB", "820 MB". Empty string when unknown. */
function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / 1e9;
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 0 : 1)} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}

/**
 * Dedicated Ollama model browser for the settings panel. Auto-detects installed
 * models on mount, supports search, and lets the user add / use / remove a model
 * in one click — replacing the generic "type a model id" form for Ollama.
 */
export function OllamaModelPicker({
  connectedModels,
  selectedModelId,
  onStateChange,
  reportError,
}: OllamaModelPickerProps) {
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await window.electronAPI?.listOllamaModels?.();
      if (!result || !result.ok) {
        setModels([]);
        setError(result?.error ?? 'Could not reach Ollama.');
        return;
      }
      setModels(result.models);
      setError(
        result.models.length === 0
          ? 'Ollama is running but has no models. Pull one with `ollama pull llama3.2`.'
          : null,
      );
    } catch (e) {
      setModels([]);
      setError(e instanceof Error ? e.message : 'Could not reach Ollama.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Detect on mount (i.e. when the user switches the provider to Ollama).
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) => m.label.toLowerCase().includes(q) || m.family.toLowerCase().includes(q),
    );
  }, [models, query]);

  const addModel = useCallback(
    async (m: OllamaModel, select: boolean) => {
      try {
        const nextState = await window.electronAPI?.saveModel?.({
          providerId: 'ollama',
          modelId: m.modelId,
          label: m.label,
        });
        if (nextState) onStateChange(nextState);
        if (select) window.electronAPI?.setSelectedModel?.(`ollama:${m.modelId}`);
      } catch (e) {
        reportError('Add Ollama model failed', e);
      }
    },
    [onStateChange, reportError],
  );

  const removeModel = useCallback(
    async (modelId: string) => {
      try {
        const nextState = await window.electronAPI?.removeModel?.(`ollama:${modelId}`);
        if (nextState) onStateChange(nextState);
      } catch (e) {
        reportError('Remove model failed', e);
      }
    },
    [onStateChange, reportError],
  );

  const statusLabel = loading
    ? 'Checking Ollama…'
    : error
      ? 'Ollama unavailable'
      : `Connected · ${models.length} model${models.length === 1 ? '' : 's'}`;
  const statusTone = loading ? 'bg-amber-300/80' : error ? 'bg-rose-300/80' : 'bg-emerald-300/80';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${statusTone}`} />
          <span className="truncate text-[12px] text-[color:var(--sf-text-2)]">{statusLabel}</span>
        </div>
        <button
          type="button"
          aria-label="Refresh model list"
          title="Refresh"
          disabled={loading}
          onClick={refresh}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/12 bg-white/10 text-[color:var(--sf-text-2)] transition-colors hover:bg-white/14 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} />
        </button>
      </div>

      <label className="relative block">
        <Search
          size={13}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--sf-muted)]"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search installed models…"
          className="w-full rounded-2xl border border-white/12 bg-white/[0.06] py-2.5 pl-9 pr-3 text-[13px] text-white outline-none placeholder:text-[color:var(--sf-muted)]"
        />
      </label>

      {error ? (
        <div className="rounded-xl border border-rose-200/18 bg-rose-300/10 px-3 py-2 text-[12px] leading-relaxed text-[color:var(--sf-text)]">
          {error}
        </div>
      ) : null}

      <div className="max-h-[320px] space-y-1.5 overflow-y-auto pr-0.5">
        {filtered.map((m) => {
          const id = `ollama:${m.modelId}`;
          const added = connectedModels.some((cm) => cm.id === id);
          const selected = selectedModelId === id;
          const meta = [m.paramSize, m.family, formatSize(m.size)].filter(Boolean).join(' · ');
          return (
            <div
              key={m.modelId}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                selected
                  ? 'border-emerald-200/25 bg-emerald-300/[0.08]'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Cpu size={15} className="shrink-0 text-[color:var(--sf-muted)]" />
                <div className="min-w-0">
                  <div className="truncate text-[13px] text-white">{m.label}</div>
                  {meta ? (
                    <div className="truncate text-[11px] text-[color:var(--sf-muted)]">{meta}</div>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {selected ? (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-200/25 bg-emerald-300/10 px-2.5 py-1 text-[11px] text-white">
                    <Check size={11} strokeWidth={2.5} /> Selected
                  </span>
                ) : added ? (
                  <button
                    type="button"
                    onClick={() => window.electronAPI?.setSelectedModel?.(id)}
                    className="rounded-full border border-white/12 bg-white/10 px-2.5 py-1 text-[11px] text-white transition-colors hover:bg-white/14"
                  >
                    Use
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => addModel(m, true)}
                    className="rounded-full border border-blue-100/20 bg-[linear-gradient(145deg,rgba(121,182,255,0.86),rgba(127,147,255,0.82))] px-2.5 py-1 text-[11px] text-white transition-all hover:brightness-110"
                  >
                    Add &amp; use
                  </button>
                )}
                {added ? (
                  <button
                    type="button"
                    aria-label={`Remove ${m.label}`}
                    title="Remove"
                    onClick={() => removeModel(m.modelId)}
                    className="grid h-7 w-7 place-items-center rounded-full border border-white/12 bg-white/10 text-[color:var(--sf-text-2)] transition-colors hover:bg-white/14"
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {!loading && !error && filtered.length === 0 && models.length > 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 px-3 py-4 text-center text-[12px] text-[color:var(--sf-text-2)]">
            No models match “{query}”.
          </div>
        ) : null}
      </div>
    </div>
  );
}
