import { useState } from 'react';
import type { ButtonVariant, StatusTone } from '../components/ui';
import { Button, Card, Input, Row, StatusDot, Toggle } from '../components/ui';
import { components } from './sideflow.tokens.js';

/**
 * The primitives layer, rendered. Reached at `?view=primitives`.
 *
 * This is a proof sheet, not a screen: it exists so every state in the
 * component matrix can be seen at once, and so the tokens registered in
 * tailwind.config.mjs are exercised by something real. No app code imports it.
 *
 * Hover and press states are live — the static columns show the resting state
 * of each variant; the last column of the button table is interactive.
 */

function SectionHeading({ n, title, note }: { n: string; title: string; note: string }) {
  return (
    <div className="flex items-baseline gap-pair">
      <h2 className="m-0 font-mono text-caps uppercase text-text-muted">
        {n} — {title}
      </h2>
      <span className="text-label text-text-muted">{note}</span>
    </div>
  );
}

function ColumnLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
      {children}
    </span>
  );
}

const BUTTON_ROWS: Array<{ variant: ButtonVariant; label: string; note: string }> = [
  { variant: 'primary', label: 'Ask SideFlow', note: 'one per view' },
  { variant: 'secondary', label: 'Switch model', note: 'neutral fill' },
  { variant: 'ghost', label: 'Copy thread', note: 'toolbar default' },
  { variant: 'destructive', label: 'Delete history', note: 'confirm step only' },
];

/**
 * The resting fill each variant is keyed by, so a forced state can target the
 * right button without a per-variant attribute.
 */
const VARIANT_ANCHOR: Record<ButtonVariant, string> = {
  primary: 'bg-accent',
  secondary: 'bg-surface-3',
  ghost: 'bg-transparent',
  destructive: 'bg-danger-bg',
};

/** Built from `components.button`, so the proof sheet reads the same source. */
const FORCED_STATE_CSS = (['hover', 'active'] as const)
  .flatMap((state) =>
    (Object.keys(VARIANT_ANCHOR) as ButtonVariant[]).map((variant) => {
      const s = components.button[variant][state];
      const decls = [
        `background-color: ${s.bg}`,
        `color: ${s.fg}`,
        s.border !== 'none' ? `border-color: ${s.border}` : null,
      ].filter(Boolean);
      return `[data-force="${state}"].${VARIANT_ANCHOR[variant]} { ${decls.join('; ')}; }`;
    }),
  )
  .join('\n');

const DOTS: Array<{ tone: StatusTone; label: string }> = [
  { tone: 'ok', label: 'Connected' },
  { tone: 'busy', label: 'Streaming' },
  { tone: 'warn', label: 'Rate limited' },
  { tone: 'error', label: 'Key invalid' },
  { tone: 'idle', label: 'Idle' },
  { tone: 'off', label: 'Offline' },
  { tone: 'disabled', label: 'Locked' },
];

export default function PrimitivesGallery() {
  const [toggles, setToggles] = useState({ anthropic: true, openai: false });
  const [selectedRow, setSelectedRow] = useState(2);
  const [selectedCard, setSelectedCard] = useState(2);

  return (
    <div className="h-full overflow-auto bg-surface-0 font-sans text-text-primary">
      <span className="sf-grain" aria-hidden />

      <div className="relative mx-auto flex max-w-[1100px] flex-col gap-section px-[32px] py-[24px]">
        <header className="flex flex-col gap-group">
          <h1 className="m-0 max-w-[24ch] font-serif text-display text-text-primary">
            The same system, warmed up and given a pulse.
          </h1>
          <p className="m-0 max-w-[70ch] text-body text-text-secondary">
            Every state below is read from the component matrix in
            <span className="font-mono text-mono"> sideflow.tokens.js</span>. Nothing on this page
            is wired into the overlay or the manager.
          </p>
        </header>

        {/* ---------------------------------------------------------- */}
        <section className="flex flex-col gap-block">
          <SectionHeading
            n="01"
            title="Buttons"
            note="Flat warm fills, r5, hairline. Press scales to 0.985 and settles on a spring."
          />
          <div className="overflow-hidden rounded-card border border-border">
            <div className="grid grid-cols-[116px_repeat(5,1fr)] items-center gap-card border-b border-border bg-surface-2 px-panel py-pair">
              <ColumnLabel>variant</ColumnLabel>
              <ColumnLabel>default</ColumnLabel>
              <ColumnLabel>hover</ColumnLabel>
              <ColumnLabel>active</ColumnLabel>
              <ColumnLabel>disabled</ColumnLabel>
              <ColumnLabel>live · spring</ColumnLabel>
            </div>
            {BUTTON_ROWS.map(({ variant, label, note }, i) => (
              <div
                key={variant}
                className={`grid grid-cols-[116px_repeat(5,1fr)] items-center gap-card border-b border-border-subtle px-panel py-card ${
                  i % 2 === 1 ? 'bg-surface-1' : ''
                }`}
              >
                <div className="flex flex-col gap-hair">
                  <span className="text-label font-[560] capitalize">{variant}</span>
                  <span className="text-mono-sm text-text-muted">{note}</span>
                </div>
                {/* Static columns: the `data-state` attributes drive the forced
                    hover/active styling in the stylesheet below. */}
                <Button variant={variant} className="pointer-events-none">
                  {label}
                </Button>
                <Button variant={variant} data-force="hover" className="pointer-events-none">
                  {label}
                </Button>
                <Button
                  variant={variant}
                  data-force="active"
                  className="pointer-events-none scale-[0.985]"
                >
                  {label}
                </Button>
                <Button variant={variant} disabled>
                  {label}
                </Button>
                <Button variant={variant}>{label}</Button>
              </div>
            ))}
          </div>
          <div className="flex items-start gap-[10px]">
            <span className="mt-[1px] inline-flex h-[16px] flex-none items-center rounded-dot border border-accent-border px-[5px] font-mono text-mono-sm text-accent">
              optical
            </span>
            <span className="max-w-[82ch] text-label leading-[18px] text-text-secondary">
              Filled variants pad 0 11px, not 12 — a border reads wider than a fill, so a filled and
              a bordered button only look equal at 11 vs 12. Ghost drops to 9 so its label aligns
              with its neighbours' labels, not their boxes.
            </span>
          </div>
        </section>

        {/* ---------------------------------------------------------- */}
        <section className="flex flex-col gap-block">
          <SectionHeading
            n="02"
            title="Inputs"
            note="Recessed at r7, h32. Focus is a border swap — no ring, no glow."
          />
          <div className="grid grid-cols-3 gap-x-block gap-y-panel">
            <div className="flex flex-col gap-row">
              <ColumnLabel>default</ColumnLabel>
              <Input placeholder="Ask about this conversation…" />
            </div>
            <div className="flex flex-col gap-row">
              <ColumnLabel>focus · click in</ColumnLabel>
              <Input defaultValue="Summarize the tradeoffs" />
            </div>
            <div className="flex flex-col gap-row">
              <ColumnLabel>error</ColumnLabel>
              <Input defaultValue="sk-…" error="Key rejected by provider." />
            </div>
            <div className="flex flex-col gap-row">
              <ColumnLabel>disabled</ColumnLabel>
              <Input placeholder="Requires local index" disabled />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------- */}
        <section className="flex flex-col gap-block">
          <SectionHeading
            n="03"
            title="Cards"
            note="r9, 14px interior. Selection is a border and a 2px bar, never a fill."
          />
          <div className="grid grid-cols-4 gap-group">
            {['default', 'hover me', 'selected', 'disabled'].map((state, i) => (
              <Card
                key={state}
                interactive={i === 1}
                selected={selectedCard === i}
                disabled={i === 3}
                onClick={() => i !== 3 && setSelectedCard(i)}
                className={i !== 3 ? 'cursor-pointer' : undefined}
              >
                <div className="flex flex-col gap-row">
                  <div className="flex items-center justify-between">
                    <span className="text-strong">Context</span>
                    <span className="font-mono text-mono-sm text-text-muted">{state}</span>
                  </div>
                  <p className="m-0 text-label leading-[18px] text-text-secondary">
                    41 turns captured from the active tab.
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* ---------------------------------------------------------- */}
        <section className="flex flex-col gap-block">
          <SectionHeading
            n="04"
            title="Rows, status, toggles"
            note="30px rows, 6px dots. Click a row — the bar is the selection."
          />
          <div className="flex flex-wrap items-start gap-block">
            <div className="min-w-[380px] flex-1 overflow-hidden rounded-card border border-border">
              <div className="flex h-row items-center border-b border-border bg-surface-2 px-group">
                <ColumnLabel>Recent threads</ColumnLabel>
              </div>
              {[
                { title: 'Rewrite the retry backoff', tone: 'ok' as StatusTone, at: '2m' },
                { title: 'Warm neutral fill on hover', tone: 'idle' as StatusTone, at: '14m' },
                { title: 'Selected — 2px accent bar', tone: 'busy' as StatusTone, at: '1h' },
                { title: 'Disabled — archive locked', tone: 'disabled' as StatusTone, at: '3d' },
              ].map((row, i) => (
                <Row
                  key={row.title}
                  selected={selectedRow === i}
                  disabled={i === 3}
                  divided={i < 3}
                  onClick={() => i !== 3 && setSelectedRow(i)}
                  className={i !== 3 ? 'cursor-pointer' : undefined}
                >
                  <StatusDot tone={row.tone} />
                  <span className="flex-1 truncate">{row.title}</span>
                  <span className="font-mono text-mono-sm text-text-muted">{row.at}</span>
                </Row>
              ))}
            </div>

            <div className="flex min-w-[300px] flex-1 flex-col gap-[10px]">
              <div className="flex flex-wrap gap-row">
                {DOTS.map(({ tone, label }) => (
                  <div
                    key={tone}
                    className="flex h-xs items-center gap-row rounded-dot border border-border bg-surface-2 px-pair"
                  >
                    <StatusDot tone={tone} />
                    <span className="text-label">{label}</span>
                  </div>
                ))}
              </div>

              <Card padded>
                <div className="flex flex-col gap-group">
                  {(['anthropic', 'openai'] as const).map((k) => (
                    <div key={k} className="flex items-center justify-between">
                      <span className="text-label capitalize">{k}</span>
                      <Toggle
                        checked={toggles[k]}
                        onChange={(v) => setToggles((t) => ({ ...t, [k]: v }))}
                        aria-label={`Enable ${k}`}
                      />
                    </div>
                  ))}
                </div>
              </Card>

              <Card padded className="bg-surface-1">
                <div className="flex flex-col gap-pair">
                  <span className="font-serif text-quote italic text-text-serif">
                    Nothing asked yet — the thread is read and waiting.
                  </span>
                  <span className="text-label leading-[18px] text-text-muted">
                    The serif appears once per surface, in the line that speaks rather than labels.
                  </span>
                </div>
              </Card>
            </div>
          </div>
        </section>
      </div>

      {/* The static hover/active columns cannot use :hover, so the same states
          are forced through data-force — generated from the matrix rather than
          transcribed, so the proof sheet cannot drift from what it is proving. */}
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: generated from the token matrix, no user input */}
      <style dangerouslySetInnerHTML={{ __html: FORCED_STATE_CSS }} />
    </div>
  );
}
