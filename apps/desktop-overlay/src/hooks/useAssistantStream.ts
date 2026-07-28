import { useCallback, useEffect, useRef, useState } from 'react';

export type Role = 'user' | 'ai';

export interface ChatMessage {
  id: number;
  role: Role;
  content: string;
  time: string;
  /** True while the assistant response is still streaming in. */
  streaming?: boolean;
  /** True when the turn failed — surfaces a Retry action. */
  error?: boolean;
  /** True for placeholder/intro lines that should not offer copy/regenerate. */
  system?: boolean;
}

let nextId = 1;
const uid = () => nextId++;

function formatTime() {
  return new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

const INTRO_CONTENT =
  'SideFlow answers using your synced browser chat. Open ChatGPT, Claude, or Gemini with the extension until context appears above—then you can ask follow-ups here.';
const TIMEOUT_CONTENT =
  'Timed out waiting for the assistant. Check your connection and API settings, then try again.';

function makeIntro(content: string): ChatMessage {
  return { id: uid(), role: 'ai', content, time: formatTime(), system: true };
}

/** Map a persisted SideFlow thread into the overlay's local message shape. */
function hydrateMessages(thread: SideflowChat | null | undefined): ChatMessage[] {
  if (!thread || !Array.isArray(thread.messages) || thread.messages.length === 0) {
    return [makeIntro(INTRO_CONTENT)];
  }
  return thread.messages.map((m) => ({
    id: uid(),
    role: m.role === 'assistant' ? 'ai' : 'user',
    content: m.content,
    time: formatTime(),
  }));
}

interface UseAssistantStreamArgs {
  activeConversationId: string | null;
  chatContextAvailable: boolean;
  /** Follow-up threads for the active conversation (most-recent first). */
  threads: SideflowChat[];
  /** Id of the active thread, or null when the conversation has none yet. */
  activeThreadId: string | null;
}

/**
 * Owns the overlay chat thread: message state, streaming lifecycle, and the
 * send / stop / regenerate / retry / new-chat actions. Streaming arrives over
 * the `assistant-chunk|done|error` IPC channels; cancellation and thread reset
 * are mirrored to the desktop backend so the LLM history stays in sync.
 */
export function useAssistantStream({
  activeConversationId,
  chatContextAvailable,
  threads,
  activeThreadId,
}: UseAssistantStreamArgs) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [makeIntro(INTRO_CONTENT)]);
  const [isStreaming, setIsStreaming] = useState(false);
  const streamingAiIdRef = useRef<number | null>(null);
  const lastQuestionRef = useRef<string | null>(null);
  const isStreamingRef = useRef(false);
  // Latest threads, read inside the hydration effect without making it a
  // dependency — otherwise every desktop-state broadcast (new array ref) would
  // re-hydrate and clobber an in-flight stream.
  const threadsRef = useRef<SideflowChat[]>(threads);
  threadsRef.current = threads;

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    const cleanups: Array<() => void> = [];

    if (window.electronAPI?.onAssistantChunk) {
      cleanups.push(
        window.electronAPI.onAssistantChunk((data) => {
          const aiId = streamingAiIdRef.current;
          if (aiId == null || !data.text) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === aiId ? { ...m, content: m.content + data.text } : m)),
          );
        }),
      );
    }

    if (window.electronAPI?.onAssistantDone) {
      cleanups.push(
        window.electronAPI.onAssistantDone(() => {
          const aiId = streamingAiIdRef.current;
          if (aiId != null) {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiId ? { ...m, streaming: false } : m)),
            );
          }
          streamingAiIdRef.current = null;
          setIsStreaming(false);
        }),
      );
    }

    if (window.electronAPI?.onAssistantError) {
      cleanups.push(
        window.electronAPI.onAssistantError((data) => {
          const aiId = streamingAiIdRef.current;
          if (aiId != null) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === aiId
                  ? {
                      ...m,
                      content: m.content || `Error: ${data.error}`,
                      streaming: false,
                      error: true,
                    }
                  : m,
              ),
            );
          }
          streamingAiIdRef.current = null;
          setIsStreaming(false);
        }),
      );
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  // Guard against a stream that never completes.
  useEffect(() => {
    if (!isStreaming) return;
    const idAtStart = streamingAiIdRef.current;
    const timeoutId = window.setTimeout(() => {
      if (streamingAiIdRef.current !== idAtStart) return;
      streamingAiIdRef.current = null;
      setIsStreaming(false);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === idAtStart
            ? {
                ...m,
                content: m.content || TIMEOUT_CONTENT,
                streaming: false,
                error: !m.content,
              }
            : m,
        ),
      );
    }, 60_000);
    return () => window.clearTimeout(timeoutId);
  }, [isStreaming]);

  // Hydrate the thread whenever the active thread *identity* changes — switching
  // conversations, switching threads, or starting a new chat. Deliberately keyed
  // only on (conversationId, threadId), never on the threads array, so routine
  // state broadcasts don't reset a thread mid-stream.
  useEffect(() => {
    window.electronAPI?.cancelAssistant?.();
    streamingAiIdRef.current = null;
    lastQuestionRef.current = null;
    setIsStreaming(false);
    const active = activeThreadId
      ? (threadsRef.current.find((t) => t.id === activeThreadId) ?? null)
      : null;
    setMessages(hydrateMessages(active));
  }, [activeConversationId, activeThreadId]);

  const doAsk = useCallback(async (aiId: number, question: string, mode?: 'regenerate') => {
    try {
      const result = await window.electronAPI?.askAssistant?.({
        question,
        mode,
        // Pin the turn to the conversation the user is actually looking at.
        // Context switching is async, so without this a question sent right
        // after a switch is answered against the previous conversation.
        conversationId: activeConversationId,
      });
      if (result && !result.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiId
              ? {
                  ...m,
                  content: result.content,
                  streaming: false,
                  error: true,
                }
              : m,
          ),
        );
        if (streamingAiIdRef.current === aiId) streamingAiIdRef.current = null;
        setIsStreaming(false);
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiId
            ? {
                ...m,
                content: 'Failed to contact desktop assistant.',
                streaming: false,
                error: true,
              }
            : m,
        ),
      );
      if (streamingAiIdRef.current === aiId) streamingAiIdRef.current = null;
      setIsStreaming(false);
    }
  }, []);

  const runTurn = useCallback(
    (question: string, opts: { mode?: 'regenerate'; addUserBubble: boolean }) => {
      lastQuestionRef.current = question;
      const aiId = uid();
      streamingAiIdRef.current = aiId;
      setMessages((prev) => {
        const withUser: ChatMessage[] = opts.addUserBubble
          ? [
              ...prev,
              {
                id: uid(),
                role: 'user',
                content: question,
                time: formatTime(),
              },
            ]
          : prev;
        return [
          ...withUser,
          {
            id: aiId,
            role: 'ai',
            content: '',
            time: formatTime(),
            streaming: true,
          },
        ];
      });
      setIsStreaming(true);
      void doAsk(aiId, question, opts.mode);
    },
    [doAsk],
  );

  const send = useCallback(
    (raw: string) => {
      const question = raw.trim();
      if (!question || isStreamingRef.current || !chatContextAvailable) return;
      runTurn(question, { addUserBubble: true });
    },
    [chatContextAvailable, runTurn],
  );

  // Re-run the last question. `regenerate` replaces the prior answer (backend
  // drops the last turn); `retry` re-asks after a failure (nothing persisted).
  const rerun = useCallback(
    (mode?: 'regenerate') => {
      const question = lastQuestionRef.current;
      if (!question || isStreamingRef.current) return;
      setMessages((prev) => {
        const copy = [...prev];
        while (copy.length && copy[copy.length - 1].role === 'ai') copy.pop();
        return copy;
      });
      runTurn(question, { mode, addUserBubble: false });
    },
    [runTurn],
  );

  const regenerate = useCallback(() => rerun('regenerate'), [rerun]);
  const retry = useCallback(() => rerun(undefined), [rerun]);

  const stop = useCallback(() => {
    window.electronAPI?.cancelAssistant?.();
  }, []);

  // Start a fresh thread, preserving the existing one. The backend pointer change
  // flows back as a new activeThreadId and the hydration effect resets the view;
  // we also reset optimistically so it feels instant.
  const startNewChat = useCallback(() => {
    window.electronAPI?.cancelAssistant?.();
    streamingAiIdRef.current = null;
    lastQuestionRef.current = null;
    setIsStreaming(false);
    setMessages([makeIntro(INTRO_CONTENT)]);
    if (activeConversationId) void window.electronAPI?.startSideflowChat?.(activeConversationId);
  }, [activeConversationId]);

  // Switch to an existing thread; hydration handles loading its history.
  const switchThread = useCallback(
    (chatId: string) => {
      if (!activeConversationId || chatId === activeThreadId) return;
      void window.electronAPI?.setActiveSideflowChat?.(activeConversationId, chatId);
    },
    [activeConversationId, activeThreadId],
  );

  return {
    messages,
    isStreaming,
    send,
    stop,
    regenerate,
    retry,
    startNewChat,
    switchThread,
  };
}

export type AssistantStream = ReturnType<typeof useAssistantStream>;
