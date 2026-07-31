import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquarePlus, Settings, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantStream } from '../../hooks/useAssistantStream';
import { formatAccelerator } from '../../lib/format';
import { useMotion } from '../../lib/motion';
import type { StatusTone } from '../ui';
import { Button, cn, StatusDot } from '../ui';
import { ContextPicker } from './ContextPicker';
import { MessageBubble } from './MessageBubble';
import { ModelSelector } from './ModelSelector';
import { DisconnectedState, EmptyState, ErrorCard, ThinkingCard } from './PanelStates';
import { ThreadSwitcher } from './ThreadSwitcher';

/** 20px square icon button for the 32px header. Ghost, so focus is a border swap. */
const HEADER_BUTTON = cn(
  'grid h-[20px] w-[20px] shrink-0 place-items-center rounded-dot border border-transparent',
  '!px-0 text-text-muted outline-none transition-colors duration-tint ease-linear',
  'hover:bg-surface-3 hover:text-text-primary focus-visible:border-accent',
);

export interface PanelContentProps {
  context: string;
  chatContextAvailable: boolean;
  activeConversationId: string | null;
  conversations: CapturedConversation[];
  threads: SideflowChat[];
  activeThreadId: string | null;
  extensionConnected: boolean;
  sourceGenerating: boolean;
  modelsState: ModelsState;
  showFloatingOrb: boolean;
  /** Electron accelerator currently registered for show/hide. */
  toggleShortcut: string;
  /** Quality of the captured conversation; anything but 'primary' warns. */
  scrapeQuality: ScrapeQuality;
  onCollapse: () => void;
  assistant: AssistantStream;
}

/**
 * The expanded chat UI. Five bands at fixed heights with one scroller, per the
 * reference: header 32 · thread strip 28 (conditional) · message body · composer
 * · footer 28. The panel is a fixed 488 tall, so only the body may grow.
 *
 * The shell (not this) owns the morph and the drag; this is pure content.
 */
export function PanelContent({
  context,
  chatContextAvailable,
  activeConversationId,
  conversations,
  threads,
  activeThreadId,
  extensionConnected,
  sourceGenerating,
  modelsState,
  showFloatingOrb,
  toggleShortcut,
  scrapeQuality,
  onCollapse,
  assistant,
}: PanelContentProps) {
  const { messages, isStreaming, send, stop, regenerate, retry, startNewChat, switchThread } =
    assistant;
  const [input, setInput] = useState('');
  const [openMenu, setOpenMenu] = useState<'model' | 'context' | null>(null);
  const [showThreadPrompt, setShowThreadPrompt] = useState(false);
  const promptedConvRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { popoverVariants } = useMotion();

  // Clear the composer when the active synced chat changes.
  useEffect(() => {
    setInput('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
  }, [activeConversationId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!window.electronAPI?.onFocusInput) return;
    return window.electronAPI.onFocusInput(() =>
      window.setTimeout(() => inputRef.current?.focus(), 0),
    );
  }, []);

  // Escape closes an open dropdown first, otherwise collapses the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openMenu) {
        setOpenMenu(null);
        return;
      }
      onCollapse();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu, onCollapse]);

  const autoResize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 72) + 'px';
  };

  const submit = useCallback(() => {
    const val = input.trim();
    if (!val || isStreaming || !chatContextAvailable) return;
    setInput('');
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.focus();
    }
    send(val);
  }, [input, isStreaming, chatContextAvailable, send]);

  const toggleMenu = (menu: 'model' | 'context') =>
    setOpenMenu((cur) => (cur === menu ? null : menu));
  const closeMenu = (menu: 'model' | 'context') =>
    setOpenMenu((cur) => (cur === menu ? null : cur));

  // Prompt-on-open: when the panel opens (mounts fresh per expand) or the active
  // conversation changes to one that already has follow-up history, offer to
  // continue it or start fresh. Shown once per conversation per open.
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activeThreadHasHistory = Boolean(activeThread && activeThread.messages.length > 0);
  useEffect(() => {
    if (activeThreadHasHistory) {
      if (promptedConvRef.current !== activeConversationId) {
        promptedConvRef.current = activeConversationId;
        setShowThreadPrompt(true);
      }
    } else {
      setShowThreadPrompt(false);
    }
  }, [activeConversationId, activeThreadHasHistory]);

  /* ---------------------------------------------------------------- */
  /* Derived view state — read from what the hook already tracks.      */
  /* ---------------------------------------------------------------- */

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const turnCount = activeConversation?.messageCount ?? null;
  const site = activeConversation?.site ?? null;
  const modelLabel =
    modelsState.models.find((m) => m.id === modelsState.selectedId)?.label ?? 'the model';

  // The intro line is a placeholder, not a turn — the empty state replaces it.
  const realMessages = messages.filter((m) => !m.system);
  const lastMessage = messages[messages.length - 1];
  const hasError = Boolean(lastMessage?.error);

  /**
   * Between send and the first token the assistant message exists, is marked
   * streaming, and is still empty. That window had no affordance beyond a
   * blinking caret, which reads the same as a stalled request.
   *
   * Derived rather than signalled: the backend does emit an empty first chunk
   * for exactly this, but the renderer discards falsy chunk text, so the signal
   * never arrives. Deriving it needs no IPC or state change, and it stays
   * correct even if that chunk is never sent.
   */
  const isThinking = isStreaming && realMessages.some((m) => m.streaming && m.content === '');

  const sourceTone: StatusTone = !extensionConnected
    ? 'off'
    : hasError
      ? 'error'
      : isStreaming
        ? 'busy'
        : chatContextAvailable
          ? 'ok'
          : 'idle';

  const footerStatus = !extensionConnected
    ? { text: 'bridge offline', className: 'text-text-disabled' }
    : hasError
      ? { text: 'failed', className: 'text-danger-hover' }
      : isThinking
        ? { text: `${turnCount ?? 0} turns sent`, className: 'text-text-muted' }
        : isStreaming
          ? { text: 'streaming', className: 'text-accent' }
          : {
              text: `${formatAccelerator(toggleShortcut)} ${showFloatingOrb ? 'toggle' : 'close'} · esc hide`,
              className: 'text-text-muted',
            };

  const composerDisabled = isStreaming || !chatContextAvailable;

  return (
    <div className="sf-content relative z-10 flex h-full min-h-0 flex-col">
      {/* ---- Header · 32 -------------------------------------------- */}
      <header className="flex h-md shrink-0 select-none items-center gap-pair border-b border-border bg-surface-2 pl-group pr-pair">
        <StatusDot tone={sourceTone} />
        {extensionConnected ? (
          <>
            <span className="shrink-0 text-label font-[560] text-text-primary">
              {site ?? 'SideFlow'}
            </span>
            <span
              className="min-w-0 flex-1 truncate text-label text-text-secondary"
              title={context}
            >
              {context}
            </span>
            <ContextPicker
              conversations={conversations}
              activeConversationId={activeConversationId}
              label={context}
              open={openMenu === 'context'}
              onToggle={() => toggleMenu('context')}
              onClose={() => closeMenu('context')}
            />
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-label font-[560] text-text-muted">
              No conversation synced
            </span>
            <span className="shrink-0 font-mono text-mono-sm text-text-disabled">offline</span>
          </>
        )}

        <div className="flex shrink-0 items-center gap-hair">
          <button
            type="button"
            data-no-window-drag
            className={HEADER_BUTTON}
            aria-label="New chat"
            title="New chat"
            onClick={(e) => {
              e.stopPropagation();
              startNewChat();
            }}
          >
            <MessageSquarePlus size={12} strokeWidth={2.25} />
          </button>
          {/* The overlay previously had no route to settings at all, while the
              missing-API-key error told the user to go there. */}
          <button
            type="button"
            data-no-window-drag
            className={HEADER_BUTTON}
            aria-label="Open SideFlow settings"
            title="Settings"
            onClick={(e) => {
              e.stopPropagation();
              window.electronAPI?.openSettings?.();
            }}
          >
            <Settings size={12} strokeWidth={2.25} />
          </button>
          <button
            type="button"
            className={HEADER_BUTTON}
            aria-label="Close SideFlow panel"
            title="Close"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button !== 0) return;
              onCollapse();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onCollapse();
            }}
          >
            <X size={12} strokeWidth={2.25} />
          </button>
        </div>
      </header>

      {/* ---- Thread strip · 28, only with a second thread ----------- */}
      {extensionConnected && (
        <ThreadSwitcher
          threads={threads}
          activeThreadId={activeThreadId}
          onSwitch={switchThread}
          onDelete={(chatId) => void window.electronAPI?.deleteSideflowChat?.(chatId)}
        />
      )}

      {/* ---- Notices ------------------------------------------------ */}
      {sourceGenerating && (
        <div className="shrink-0 border-b border-border-subtle bg-surface-1 px-group py-row text-mono-sm text-text-muted">
          Source chat is still generating…
        </div>
      )}
      {/* The whole point of tracking scrape quality. Without this the user gets a
          confidently wrong answer built from partial context and no way to know
          the capture, rather than the model, was at fault. */}
      {scrapeQuality !== 'primary' && chatContextAvailable && (
        <div className="shrink-0 border-b border-danger-border bg-danger-quietBg px-group py-row text-label leading-[16px] text-warning">
          Context may be incomplete — SideFlow's reader for this site needs an update.{' '}
          <button
            type="button"
            data-no-window-drag
            className="underline underline-offset-2 outline-none hover:text-text-primary"
            onClick={(e) => {
              e.stopPropagation();
              window.open(
                'https://github.com/ameymalhotra/SideFlow/issues/new?template=scraper-broken.yml',
                '_blank',
                'noopener',
              );
            }}
          >
            Report it
          </button>
        </div>
      )}

      <AnimatePresence>
        {showThreadPrompt ? (
          <motion.div
            data-no-window-drag
            variants={popoverVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex shrink-0 items-center justify-between gap-pair overflow-hidden border-b border-border bg-surface-2 px-group py-pair"
          >
            <span className="min-w-0 text-label leading-[16px] text-text-secondary">
              Continue this thread, or start a new one?
            </span>
            <div className="flex shrink-0 items-center gap-pair">
              <Button variant="ghost" onClick={() => setShowThreadPrompt(false)}>
                Continue
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowThreadPrompt(false);
                  startNewChat();
                }}
              >
                New chat
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* ---- Body · the only scroller ------------------------------- */}
      {!extensionConnected ? (
        <DisconnectedState hasModel={modelsState.models.length > 0} />
      ) : realMessages.length === 0 ? (
        <EmptyState
          turnCount={turnCount}
          site={site}
          disabled={!chatContextAvailable}
          onAsk={send}
        />
      ) : (
        <div
          ref={scrollRef}
          className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-group overflow-y-auto p-group"
        >
          <AnimatePresence initial={false}>
            {realMessages.map((m, index) => {
              if (m.role === 'ai' && m.streaming && m.content === '') {
                return (
                  <ThinkingCard
                    key={m.id}
                    turnCount={turnCount}
                    site={site}
                    modelLabel={modelLabel}
                  />
                );
              }
              if (m.role === 'ai' && m.error) {
                return (
                  <ErrorCard
                    key={m.id}
                    message={m.content}
                    onRetry={retry}
                    canRetry={!isStreaming}
                  />
                );
              }
              const isLast = index === realMessages.length - 1;
              return (
                <MessageBubble
                  key={m.id}
                  message={m}
                  showRegenerate={
                    isLast && m.role === 'ai' && !m.streaming && !m.error && !isStreaming
                  }
                  showRetry={false}
                  onRegenerate={regenerate}
                  onRetry={retry}
                />
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* ---- Composer ----------------------------------------------- */}
      <div
        data-no-window-drag
        className="flex shrink-0 items-end gap-pair border-t border-border bg-surface-2 p-pair"
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          disabled={composerDisabled}
          placeholder={
            !extensionConnected
              ? 'Connect a browser to ask about a thread'
              : isStreaming
                ? 'Waiting for the answer…'
                : chatContextAvailable
                  ? 'Ask about this conversation…'
                  : 'Sync a browser chat first…'
          }
          className={cn(
            'scrollbar-hide max-h-[72px] min-h-sm flex-1 resize-none rounded-field border px-[10px] py-[5px]',
            'text-body outline-none transition-colors duration-tint ease-linear',
            'bg-surface-1 border-border text-text-primary caret-accent',
            'placeholder:text-[color:var(--sf-input-placeholder)]',
            'hover:border-border-strong focus:border-accent',
            'disabled:bg-[color:var(--sf-input-bg-disabled)] disabled:border-border-subtle',
            'disabled:text-text-faint disabled:placeholder:text-text-faint',
          )}
          onChange={(e) => {
            setInput(e.target.value);
            autoResize(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />

        {isStreaming ? (
          <Button variant="secondary" onClick={stop} aria-label="Stop generating" title="Stop">
            Stop
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={submit}
            disabled={!input.trim() || !chatContextAvailable}
            aria-label="Send"
            title={chatContextAvailable ? 'Send' : 'Sync chat context first'}
          >
            Send
          </Button>
        )}
      </div>

      {/* ---- Footer · 28 -------------------------------------------- */}
      <div
        data-no-window-drag
        className="flex h-sm shrink-0 items-center justify-between gap-pair border-t border-border-subtle bg-surface-1 px-group"
      >
        <ModelSelector
          models={modelsState.models}
          selectedId={modelsState.selectedId}
          open={openMenu === 'model'}
          onToggle={() => toggleMenu('model')}
          onClose={() => closeMenu('model')}
          failed={hasError}
        />
        <span className={cn('shrink-0 font-mono text-mono-sm', footerStatus.className)}>
          {footerStatus.text}
        </span>
      </div>
    </div>
  );
}
