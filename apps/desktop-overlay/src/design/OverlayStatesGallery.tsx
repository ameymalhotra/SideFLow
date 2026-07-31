import { OrbPreview, type OrbState } from '../components/overlay/OverlayOrb';
import { PanelContent, type PanelContentProps } from '../components/overlay/PanelContent';
import type { AssistantStream, ChatMessage } from '../hooks/useAssistantStream';

/**
 * Every overlay state, side by side. Reached at `?view=overlay-states`.
 *
 * A proof sheet, not a screen: it renders the real PanelContent against fixed
 * props so each state can be seen without having to reproduce it live. No app
 * code imports it, and it is lazy so it stays out of the main chunk.
 */

const noop = () => {};

function stream(messages: ChatMessage[], isStreaming = false): AssistantStream {
  return {
    messages,
    isStreaming,
    send: noop,
    stop: noop,
    regenerate: noop,
    retry: noop,
    startNewChat: noop,
    switchThread: noop,
  };
}

const T = '10:24';

const intro: ChatMessage = {
  id: 1,
  role: 'ai',
  content: 'placeholder',
  time: T,
  system: true,
};

const conversations = [
  {
    id: 'c1',
    site: 'ChatGPT',
    title: 'Rust async patterns',
    lastMessagePreview: 'Rust async patterns',
    messageCount: 41,
    updatedAt: Date.now(),
  },
  {
    id: 'c2',
    site: 'Claude',
    title: 'Storage engine review',
    lastMessagePreview: 'Storage engine review',
    messageCount: 18,
    updatedAt: Date.now(),
  },
] as unknown as CapturedConversation[];

const threads = [
  { id: 't1', title: 'Retries', messages: [{}], lastMessagePreview: '', updatedAt: Date.now() },
  { id: 't2', title: 'Idempotency', messages: [], lastMessagePreview: '', updatedAt: Date.now() },
] as unknown as SideflowChat[];

const modelsState = {
  models: [
    { id: 'm1', label: 'claude-sonnet-4.6' },
    { id: 'm2', label: 'gpt-5.2-codex' },
  ],
  selectedId: 'm1',
} as unknown as ModelsState;

const emptyModelsState = { models: [], selectedId: null } as unknown as ModelsState;

const BASE: Omit<PanelContentProps, 'assistant'> = {
  context: 'Rust async patterns',
  chatContextAvailable: true,
  activeConversationId: 'c1',
  conversations,
  threads: [],
  activeThreadId: null,
  extensionConnected: true,
  sourceGenerating: false,
  modelsState,
  showFloatingOrb: true,
  toggleShortcut: 'Alt+Space',
  scrapeQuality: 'primary' as ScrapeQuality,
  onCollapse: noop,
};

const QUESTION: ChatMessage = {
  id: 2,
  role: 'user',
  content: 'Which of the three retry strategies does it actually recommend, and why?',
  time: T,
};

const ANSWER_STREAMING: ChatMessage = {
  id: 3,
  role: 'ai',
  content:
    'Exponential with full jitter, capped at `30s` — the thread rejects fixed intervals because they resynchronize failures.\n\nTwo caveats follow',
  time: T,
  streaming: true,
};

const ANSWER_SETTLED: ChatMessage = {
  id: 4,
  role: 'ai',
  content:
    'Yes — the thread assumes at-least-once delivery, so the key has to outlive the process:\n\n```rust\nlet d = base * 2u32.pow(n);\nlet wait = rng.gen_range(0..d.min(30_000));\n```\n\nPersist it with the request row, not in memory.',
  time: T,
};

const FAILURE: ChatMessage = {
  id: 5,
  role: 'ai',
  content: 'No API key configured for Anthropic. Add one in settings, then retry.',
  time: T,
  error: true,
};

const PANELS: Array<{ label: string; props: PanelContentProps }> = [
  {
    label: 'Empty · synced, no follow-ups',
    props: { ...BASE, assistant: stream([intro]) },
  },
  {
    label: 'Thinking · no tokens yet',
    props: {
      ...BASE,
      assistant: stream(
        [QUESTION, { id: 3, role: 'ai', content: '', time: T, streaming: true }],
        true,
      ),
    },
  },
  {
    label: 'Streaming · tokens arriving',
    props: {
      ...BASE,
      threads,
      activeThreadId: 't1',
      assistant: stream([QUESTION, ANSWER_STREAMING], true),
    },
  },
  {
    label: 'Settled · thread with history',
    props: {
      ...BASE,
      threads,
      activeThreadId: 't2',
      assistant: stream([QUESTION, ANSWER_SETTLED]),
    },
  },
  {
    label: 'Error · no key configured',
    props: { ...BASE, assistant: stream([QUESTION, FAILURE]) },
  },
  {
    label: 'Disconnected · no extension',
    props: {
      ...BASE,
      extensionConnected: false,
      chatContextAvailable: false,
      activeConversationId: null,
      conversations: [],
      modelsState: emptyModelsState,
      assistant: stream([intro]),
    },
  },
];

const ORBS: Array<{ state: OrbState; label: string }> = [
  { state: 'idle', label: 'idle' },
  { state: 'synced', label: 'synced' },
  { state: 'working', label: 'working' },
  { state: 'error', label: 'error' },
  { state: 'disconnected', label: 'disconnected' },
];

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-mono-sm uppercase tracking-[0.06em] text-text-secondary">
      {children}
    </span>
  );
}

export default function OverlayStatesGallery() {
  return (
    <div className="h-full overflow-auto bg-surface-0 font-sans text-text-primary">
      <span className="sf-grain" aria-hidden />
      <div className="relative flex flex-col gap-section px-[32px] py-[24px]">
        <section className="flex flex-col gap-panel">
          <div className="flex items-baseline gap-group">
            <h2 className="m-0 font-mono text-caps uppercase text-text-muted">
              01 — Collapsed orb · 72px
            </h2>
            <span className="text-label text-text-muted">
              Flat fill, hairline, one dot. No glow, no badge, no count.
            </span>
          </div>
          <div className="flex flex-wrap gap-panel">
            {ORBS.map(({ state, label }) => (
              <div
                key={state}
                className="flex flex-col items-center gap-pair rounded-card border border-border bg-surface-1 p-block"
              >
                <OrbPreview state={state} />
                <Caption>{label}</Caption>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-panel">
          <div className="flex items-baseline gap-group">
            <h2 className="m-0 font-mono text-caps uppercase text-text-muted">
              02 — Expanded panel · states
            </h2>
            <span className="text-label text-text-muted">
              Header 32 · thread strip 28 (conditional) · scroll body · composer · footer 28.
            </span>
          </div>
          <div className="flex flex-wrap gap-block">
            {PANELS.map(({ label, props }) => (
              <div key={label} className="flex flex-col gap-pair">
                <Caption>{label}</Caption>
                <div className="h-[488px] w-[380px] overflow-hidden rounded-panel border border-border-strong bg-surface-1">
                  <PanelContent {...props} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
