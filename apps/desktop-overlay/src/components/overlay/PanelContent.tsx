import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquarePlus, Send, Settings, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantStream } from '../../hooks/useAssistantStream';
import { formatAccelerator } from '../../lib/format';
import { DUR, EASE_OUT } from '../../lib/motion';
import { ContextPicker } from './ContextPicker';
import { MessageBubble } from './MessageBubble';
import { ModelSelector } from './ModelSelector';
import { ThreadSwitcher } from './ThreadSwitcher';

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
 * The expanded chat UI (header, context picker, message list, composer). Rendered
 * inside the persistent OverlayShell only while expanded/leaving — it owns the
 * composer/menu state and mounts fresh per open, which the prompt-on-open logic
 * relies on. The shell (not this) owns the morph + drag; this is pure content.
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
  const [openMenu, setOpenMenu] = useState<'model' | 'context' | 'threads' | null>(null);
  const [showThreadPrompt, setShowThreadPrompt] = useState(false);
  const promptedConvRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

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

  const toggleMenu = (menu: 'model' | 'context' | 'threads') =>
    setOpenMenu((cur) => (cur === menu ? null : menu));
  const closeMenu = (menu: 'model' | 'context' | 'threads') =>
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

  return (
    <div className="sf-content relative z-10 flex h-full flex-col text-white">
      <header className="relative flex select-none items-center gap-3 px-5 pb-3 pt-4">
        <div className="relative z-0 flex min-h-[40px] min-w-0 flex-1 items-center gap-3">
          <div className="text-title font-semibold text-[color:var(--sf-text-2)]">SIDEFLOW</div>
          <div
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              extensionConnected ? 'bg-[color:var(--sf-accent)] animate-pulse' : 'bg-amber-400/80'
            }`}
            title={extensionConnected ? 'Extension connected' : 'Waiting for extension'}
          />
        </div>

        <div className="relative z-50 flex shrink-0 items-center gap-1.5">
          <ThreadSwitcher
            threads={threads}
            activeThreadId={activeThreadId}
            open={openMenu === 'threads'}
            onToggle={() => toggleMenu('threads')}
            onClose={() => closeMenu('threads')}
            onSwitch={switchThread}
            onDelete={(chatId) => void window.electronAPI?.deleteSideflowChat?.(chatId)}
          />
          <button
            type="button"
            data-no-window-drag
            className="ring-focus-soft grid h-8 w-8 place-items-center rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-text-2)] transition-all duration-200 ease-out hover:border-white/25 hover:bg-white/15 hover:text-[color:var(--sf-text)]"
            aria-label="New chat"
            title="New chat"
            onClick={(e) => {
              e.stopPropagation();
              startNewChat();
            }}
          >
            <MessageSquarePlus size={14} />
          </button>
          {/* The overlay previously had no route to settings at all, while the
              missing-API-key error told the user to go there. */}
          <button
            type="button"
            data-no-window-drag
            className="ring-focus-soft grid h-8 w-8 place-items-center rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-text-2)] transition-all duration-200 ease-out hover:border-white/25 hover:bg-white/15 hover:text-[color:var(--sf-text)]"
            aria-label="Open SideFlow settings"
            title="Settings"
            onClick={(e) => {
              e.stopPropagation();
              window.electronAPI?.openSettings?.();
            }}
          >
            <Settings size={14} />
          </button>
          <button
            type="button"
            className="ring-focus-soft grid h-8 w-8 place-items-center rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-text-2)] transition-all duration-200 ease-out hover:border-white/25 hover:bg-white/15 hover:text-[color:var(--sf-text)]"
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
            <X size={14} />
          </button>
        </div>
      </header>

      <div className="px-5 pb-2">
        <ContextPicker
          conversations={conversations}
          activeConversationId={activeConversationId}
          label={context}
          open={openMenu === 'context'}
          onToggle={() => toggleMenu('context')}
          onClose={() => closeMenu('context')}
        />
        {sourceGenerating ? (
          <div className="mt-1.5 pl-1 text-micro text-[color:var(--sf-muted)]">
            Source chat is still generating…
          </div>
        ) : null}
        {/* The whole point of tracking scrape quality. Without this the user
            gets a confidently wrong answer built from partial context and has
            no way to know the capture, rather than the model, was at fault. */}
        {scrapeQuality !== 'primary' && chatContextAvailable ? (
          <div className="mt-1.5 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2.5 py-1.5 text-micro leading-snug text-amber-100">
            Context may be incomplete — SideFlow's reader for this site needs an update.{' '}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-white"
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
        ) : null}
      </div>

      <AnimatePresence>
        {showThreadPrompt ? (
          <motion.div
            data-no-window-drag
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: DUR.fast, ease: EASE_OUT }}
            className="mx-5 mb-1 overflow-hidden rounded-xl border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)]"
          >
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 text-micro leading-snug text-[color:var(--sf-text-2)]">
                Continue this follow-up thread, or start a new one?
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  className="ring-focus-soft rounded-full border border-[color:var(--sf-border-soft)] px-2.5 py-1 text-micro text-[color:var(--sf-text-2)] transition-colors duration-150 hover:border-white/25 hover:bg-white/10"
                  onClick={() => setShowThreadPrompt(false)}
                >
                  Continue
                </button>
                <button
                  type="button"
                  className="ring-focus-soft rounded-full border border-white/20 bg-[image:var(--sf-accent-gradient)] px-2.5 py-1 text-micro text-white shadow-[var(--sf-shadow-soft)] transition-[filter] duration-150 hover:brightness-110"
                  onClick={() => {
                    setShowThreadPrompt(false);
                    startNewChat();
                  }}
                >
                  New chat
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div ref={scrollRef} className="scrollbar-hide flex-1 overflow-y-auto px-5 pb-3 pt-2">
        <AnimatePresence initial={false}>
          <div className="flex flex-col gap-3">
            {messages.map((m, index) => {
              const isLast = index === messages.length - 1;
              const showRegenerate =
                isLast && m.role === 'ai' && !m.streaming && !m.error && !m.system && !isStreaming;
              const showRetry = m.role === 'ai' && Boolean(m.error) && !isStreaming;
              return (
                <MessageBubble
                  key={m.id}
                  message={m}
                  showRegenerate={showRegenerate}
                  showRetry={showRetry}
                  onRegenerate={regenerate}
                  onRetry={retry}
                />
              );
            })}
          </div>
        </AnimatePresence>
      </div>

      <div className="relative z-10 px-5 pb-4">
        <div
          data-no-window-drag
          className="flex items-end gap-1.5 rounded-full border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] py-1 pl-3.5 pr-1 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.08)] transition-[box-shadow,border-color] duration-200 ease-out focus-within:border-white/22 focus-within:shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.2),0_0_0_3px_var(--sf-accent-soft)]"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            disabled={isStreaming || !chatContextAvailable}
            placeholder={chatContextAvailable ? 'Ask…' : 'Sync a browser chat first…'}
            className="scrollbar-hide max-h-[72px] min-h-[18px] flex-1 resize-none bg-transparent py-1.5 pl-0 pr-1 text-body text-[color:var(--sf-text)] placeholder:text-[color:var(--sf-muted)] focus:outline-none disabled:opacity-60"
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

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={isStreaming ? stop : submit}
            disabled={!isStreaming && (!input.trim() || !chatContextAvailable)}
            aria-label={isStreaming ? 'Stop generating' : 'Send'}
            title={isStreaming ? 'Stop' : chatContextAvailable ? 'Send' : 'Sync chat context first'}
            className={`ring-focus-soft mb-px grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full border text-white transition-[background-color,border-color,box-shadow,opacity,filter] duration-200 ease-out ${
              isStreaming
                ? 'border-white/20 bg-[color:var(--sf-surface-soft)] text-[color:var(--sf-text)] hover:border-white/30 hover:bg-white/15'
                : 'border-white/20 bg-[image:var(--sf-accent-gradient)] shadow-[var(--sf-shadow-soft)] hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100'
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={isStreaming ? 'stop' : 'send'}
                className="grid place-items-center"
                initial={{ opacity: 0, rotate: -50, scale: 0.6 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 50, scale: 0.6 }}
                transition={{ duration: DUR.fast, ease: EASE_OUT }}
              >
                {isStreaming ? (
                  <Square size={12} strokeWidth={2.5} fill="currentColor" />
                ) : (
                  <Send size={14} strokeWidth={2.25} />
                )}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>

        <div
          data-no-window-drag
          className="mt-1.5 flex min-h-[18px] items-center justify-between gap-2"
        >
          <div className="min-w-0 flex-1 text-micro leading-tight text-[color:var(--sf-muted)]">
            <span className="mr-3 inline">
              <span className="rounded border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] px-1.5 py-0.5">
                {formatAccelerator(toggleShortcut)}
              </span>{' '}
              {showFloatingOrb ? 'toggle' : 'close'}
            </span>
            <span className="inline">
              <span className="rounded border border-[color:var(--sf-border-soft)] bg-[color:var(--sf-surface-soft)] px-1.5 py-0.5">
                Esc
              </span>{' '}
              hide
            </span>
          </div>

          <ModelSelector
            models={modelsState.models}
            selectedId={modelsState.selectedId}
            open={openMenu === 'model'}
            onToggle={() => toggleMenu('model')}
            onClose={() => closeMenu('model')}
          />
        </div>
      </div>
    </div>
  );
}
