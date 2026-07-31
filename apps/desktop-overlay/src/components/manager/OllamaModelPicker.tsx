import { Cpu, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, cn, Input, StatusDot, type StatusTone } from '../ui';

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
  const statusTone: StatusTone = loading ? 'warn' : error ? 'error' : 'ok';

  return (
    <div className="flex flex-col gap-group">
      <div className="flex items-center justify-between gap-pair">
        <div className="flex min-w-0 items-center gap-pair">
          <StatusDot tone={statusTone} />
          <span className="truncate text-label text-text-secondary">{statusLabel}</span>
        </div>
        <button
          type="button"
          aria-label="Refresh model list"
          title="Refresh"
          disabled={loading}
          onClick={refresh}
          className={cn(
            'grid h-md w-md shrink-0 place-items-center rounded-control border border-border',
            'bg-surface-3 text-text-muted outline-none transition-colors duration-tint ease-linear',
            'hover:border-border-strong hover:text-text-primary focus-visible:border-accent',
            'disabled:pointer-events-none disabled:text-text-disabled',
          )}
        >
          <RefreshCw
            size={12}
            strokeWidth={2.25}
            className={loading ? 'animate-spin' : undefined}
          />
        </button>
      </div>

      <div className="relative block">
        <Search
          size={12}
          strokeWidth={2.25}
          className="pointer-events-none absolute left-[10px] top-1/2 -translate-y-1/2 text-text-muted"
        />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search installed models…"
          aria-label="Search installed models"
          className="pl-[28px]"
        />
      </div>

      {error ? (
        <div className="rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label leading-[18px] text-danger-hover">
          {error}
        </div>
      ) : null}

      <div className="sf-scrollbar max-h-[320px] overflow-y-auto overflow-hidden rounded-field border border-border">
        {filtered.map((m, i) => {
          const id = `ollama:${m.modelId}`;
          const added = connectedModels.some((cm) => cm.id === id);
          const selected = selectedModelId === id;
          const meta = [m.paramSize, m.family, formatSize(m.size)].filter(Boolean).join(' · ');
          return (
            <div
              key={m.modelId}
              className={cn(
                'relative flex items-center justify-between gap-pair px-group py-row',
                'transition-colors duration-tint ease-linear hover:bg-surface-3',
                i < filtered.length - 1 && 'border-b border-border-subtle',
              )}
            >
              {selected ? (
                <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
              ) : null}
              <div className="flex min-w-0 items-center gap-pair">
                <Cpu size={13} strokeWidth={2} className="shrink-0 text-text-muted" />
                <div className="flex min-w-0 flex-col gap-hair">
                  <span
                    className={cn(
                      'truncate text-label text-text-primary',
                      selected && 'font-[560]',
                    )}
                  >
                    {m.label}
                  </span>
                  {meta ? (
                    <span className="truncate font-mono text-mono-sm text-text-muted">{meta}</span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-pair">
                {selected ? (
                  <span className="flex items-center gap-row text-label text-text-secondary">
                    <StatusDot tone="ok" />
                    Selected
                  </span>
                ) : added ? (
                  <Button
                    variant="secondary"
                    onClick={() => window.electronAPI?.setSelectedModel?.(id)}
                  >
                    Use
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => addModel(m, true)}>
                    Add &amp; use
                  </Button>
                )}
                {added ? (
                  <button
                    type="button"
                    aria-label={`Remove ${m.label}`}
                    title="Remove"
                    onClick={() => removeModel(m.modelId)}
                    className={cn(
                      'grid h-md w-md place-items-center rounded-control border border-border',
                      'bg-surface-3 text-text-muted outline-none transition-colors duration-tint ease-linear',
                      'hover:border-danger hover:text-danger focus-visible:border-accent',
                    )}
                  >
                    <Trash2 size={12} strokeWidth={2.25} />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {!loading && !error && filtered.length === 0 && models.length > 0 ? (
          <div className="px-group py-block text-center text-label text-text-secondary">
            No models match “{query}”.
          </div>
        ) : null}
      </div>
    </div>
  );
}
