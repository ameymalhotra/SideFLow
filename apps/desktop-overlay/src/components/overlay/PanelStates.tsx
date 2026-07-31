import { useEffect, useRef, useState } from 'react';
import { Button, StatusDot } from '../ui';

/* ------------------------------------------------------------------ */
/* Empty — conversation synced, no follow-ups yet                      */
/* ------------------------------------------------------------------ */

/**
 * The three openers from the reference. They only call `send`, which the
 * composer already calls — no new action, just a shorter path to it.
 */
const OPENERS = [
  'Summarize the tradeoffs discussed',
  'What did it get wrong?',
  'Turn the final answer into code',
];

interface EmptyStateProps {
  turnCount: number | null;
  site: string | null;
  disabled: boolean;
  onAsk: (question: string) => void;
}

export function EmptyState({ turnCount, site, disabled, onAsk }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-panel px-group py-panel">
      <div className="flex flex-col gap-hug">
        <span className="text-strong text-text-primary">
          {turnCount == null ? 'Conversation synced' : `${turnCount} turns in context`}
        </span>
        <span className="text-label leading-[18px] text-text-secondary">
          Indexed locally{site ? ` from ${site}` : ''}. Ask anything about the thread — nothing
          leaves your machine until you send.
        </span>
      </div>

      {!disabled && (
        <div className="flex flex-col gap-hair border-t border-border">
          {OPENERS.map((opener, i) => (
            <button
              key={opener}
              type="button"
              data-no-window-drag
              onClick={() => onAsk(opener)}
              className={`flex h-md items-center gap-pair px-hug text-left transition-colors duration-tint ease-linear hover:bg-surface-2 ${
                i < OPENERS.length - 1 ? 'border-b border-border-subtle' : ''
              }`}
            >
              <span className="flex-1 truncate text-label text-text-primary">{opener}</span>
              <span className="font-mono text-mono-sm text-text-muted">↩</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Disconnected — extension not connected                              */
/* ------------------------------------------------------------------ */

function CheckRow({ done, label }: { done: boolean; label: string }) {
  return (
    <div className="flex h-xs items-center gap-pair">
      <span
        className={`w-[14px] shrink-0 font-mono text-mono-sm ${done ? 'text-success' : 'text-text-muted'}`}
      >
        {done ? '✓' : '—'}
      </span>
      <span className={`text-label ${done ? 'text-text-secondary' : 'text-text-primary'}`}>
        {label}
      </span>
    </div>
  );
}

export function DisconnectedState({ hasModel }: { hasModel: boolean }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-panel px-group py-panel">
      <div className="flex flex-col gap-hug">
        <span className="text-strong text-text-primary">Browser bridge not connected</span>
        <span className="text-label leading-[18px] text-text-secondary">
          SideFlow reads the thread in your front tab through the companion extension. Install it
          once, then the orb picks up conversations automatically.
        </span>
      </div>

      <div className="flex flex-col gap-hair border-y border-border py-pair">
        <CheckRow done label="Local daemon running" />
        <CheckRow done={hasModel} label="Model key present" />
        <CheckRow done={false} label="Extension handshake pending" />
      </div>

      <div className="flex gap-pair">
        <Button
          variant="secondary"
          data-no-window-drag
          onClick={() => window.electronAPI?.openSettings?.()}
        >
          Open settings
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Thinking — question sent, no tokens returned yet                    */
/* ------------------------------------------------------------------ */

/**
 * Ticks once a second from mount. Local to the view: the elapsed time is not
 * application state, and nothing outside this card reads it.
 */
function useElapsedSeconds() {
  const startRef = useRef(Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      setSeconds((Date.now() - startRef.current) / 1000);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  return seconds;
}

interface ThinkingCardProps {
  turnCount: number | null;
  site: string | null;
  modelLabel: string;
}

/**
 * The affordance between pressing send and the first token. Before this there
 * was only a blinking caret on an empty bubble, which is indistinguishable from
 * a stalled request.
 *
 * Every line here is something that actually happened. There are no per-step
 * timings, because the renderer is not told them — only the total elapsed, which
 * it can measure. The live step carries the busy status dot: accent, pulsing
 * 1 → 0.32 → 1 over 1.5s, the same treatment used everywhere else for "waiting".
 */
export function ThinkingCard({ turnCount, site, modelLabel }: ThinkingCardProps) {
  const seconds = useElapsedSeconds();

  return (
    <div className="flex flex-col gap-pair rounded-card border border-border bg-surface-2 p-group">
      <div className="flex items-center justify-between">
        <span className="font-mono text-mono-sm uppercase tracking-[0.04em] text-text-secondary">
          Working
        </span>
        <span className="font-mono text-mono-sm text-text-muted">{seconds.toFixed(1)}s</span>
      </div>

      <div className="flex flex-col gap-row">
        {turnCount != null && (
          <div className="flex items-center gap-pair">
            <StatusDot tone="ok" />
            <span className="flex-1 text-label text-text-secondary">
              Read {turnCount} turns{site ? ` from ${site}` : ''}
            </span>
          </div>
        )}
        <div className="flex items-center gap-pair">
          <StatusDot tone="busy" />
          <span className="flex-1 truncate text-label text-text-primary">
            Waiting on {modelLabel}
          </span>
        </div>
      </div>

      {/* Indeterminate: the model reports no progress, so neither does this. */}
      <div className="relative h-[2px] overflow-hidden rounded-full bg-border">
        <div className="animate-sweep absolute inset-y-0 w-1/3 rounded-full bg-accent" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Error — the turn failed                                             */
/* ------------------------------------------------------------------ */

interface ErrorCardProps {
  message: string;
  onRetry: () => void;
  canRetry: boolean;
}

export function ErrorCard({ message, onRetry, canRetry }: ErrorCardProps) {
  return (
    <div className="flex flex-col gap-pair rounded-card border border-danger-border bg-danger-quietBg p-group">
      <div className="flex items-center gap-pair">
        <StatusDot tone="error" />
        <span className="text-label font-[590] text-danger-hover">Request failed</span>
      </div>

      <span className="text-label leading-[18px] text-text-secondary [overflow-wrap:anywhere]">
        {message}
      </span>

      <div className="flex gap-pair pt-hug" data-no-window-drag>
        <Button variant="primary" onClick={() => window.electronAPI?.openSettings?.()}>
          Open settings
        </Button>
        {canRetry && (
          <Button variant="ghost" onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}
