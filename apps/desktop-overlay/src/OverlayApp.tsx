import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CollapsedOrb, type ExpansionOrigin } from './components/CollapsedOrb';
import { ChatPanel } from './components/overlay/ChatPanel';
import { useAssistantStream } from './hooks/useAssistantStream';
import { useOverlayDrag } from './hooks/useOverlayDrag';

export default function OverlayApp() {
  const [overlayMode, setOverlayMode] = useState<'collapsed' | 'expanded'>('collapsed');
  const [expandOrigin, setExpandOrigin] = useState<ExpansionOrigin>({ originX: 50, originY: 50 });
  const [context, setContext] = useState('Waiting for extension context');
  const [chatContextAvailable, setChatContextAvailable] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<CapturedConversation[]>([]);
  const [sideflowChats, setSideflowChats] = useState<SideflowChat[]>([]);
  const [activeSideflowChatByConversation, setActiveSideflowChatByConversation] = useState<Record<string, string>>({});
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [modelsState, setModelsState] = useState<ModelsState>({ models: [], selectedId: null });
  const [showFloatingOrb, setShowFloatingOrb] = useState(true);
  const [collapsing, setCollapsing] = useState(false);

  const drag = useOverlayDrag(overlayMode);

  // Threads for the active conversation (most-recent first) and the resolved
  // active thread id — mirrors the backend resolver: explicit pointer, else the
  // most recent thread (keeps legacy 1:1 data working).
  const threadsForActive = useMemo(
    () =>
      activeConversationId
        ? sideflowChats
            .filter((c) => c.sourceConversationId === activeConversationId)
            .sort((a, b) => b.updatedAt - a.updatedAt)
        : [],
    [sideflowChats, activeConversationId],
  );
  const activeThreadId = useMemo(() => {
    if (!activeConversationId) return null;
    return activeSideflowChatByConversation[activeConversationId] ?? threadsForActive[0]?.id ?? null;
  }, [activeConversationId, activeSideflowChatByConversation, threadsForActive]);

  const assistant = useAssistantStream({
    activeConversationId,
    chatContextAvailable,
    threads: threadsForActive,
    activeThreadId,
  });
  const isMountedRef = useRef(false);
  const collapsingRef = useRef(false);
  const collapseTimerRef = useRef<number | null>(null);

  // Finalize a collapse once the reverse morph has played: flip the mode (which
  // drives collapseOverlay() and re-clips the window to the orb circle).
  const finalizeCollapse = useCallback(() => {
    if (collapseTimerRef.current != null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    collapsingRef.current = false;
    setCollapsing(false);
    setOverlayMode('collapsed');
  }, []);

  // Begin collapse: play the exit morph first, then finalize on animationend.
  // Idempotent so spamming Esc / the close button can't strand the panel.
  const collapse = useCallback(() => {
    if (collapsingRef.current) return;
    collapsingRef.current = true;
    setCollapsing(true);
    // Safety net in case the animationend doesn't fire (e.g. element detached).
    collapseTimerRef.current = window.setTimeout(finalizeCollapse, 460);
  }, [finalizeCollapse]);

  // Keep a stable handle so the IPC mode listener (mounted once) calls the latest collapse.
  const collapseRef = useRef(collapse);
  collapseRef.current = collapse;

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current != null) window.clearTimeout(collapseTimerRef.current);
    };
  }, []);

  const dragHandlers = useMemo(
    () => ({
      onPointerDown: drag.handleStartDrag,
      onPointerMove: drag.handleMoveDrag,
      onPointerUp: drag.handleEndDrag,
      onPointerCancel: drag.handleEndDrag,
    }),
    [drag.handleStartDrag, drag.handleMoveDrag, drag.handleEndDrag],
  );

  const sourceGenerating = useMemo(() => {
    const active = conversations.find((c) => c.id === activeConversationId) ?? conversations[0] ?? null;
    const last = active?.messages?.[active.messages.length - 1];
    return Boolean(last?.isStreaming);
  }, [conversations, activeConversationId]);

  useEffect(() => {
    document.documentElement.dataset.sideflowUi = overlayMode;
  }, [overlayMode]);

  useEffect(() => {
    const cleanups: Array<() => void> = [];

    if (window.electronAPI?.onContextUpdate) {
      cleanups.push(
        window.electronAPI.onContextUpdate((data) => {
          setContext(data.label);
          setChatContextAvailable(data.chatAvailable);
          if (data.activeConversationId !== undefined) {
            setActiveConversationId(data.activeConversationId ?? null);
          }
        }),
      );
    }

    const applyDesktopState = (s: DesktopState) => {
      if (s?.preferences) setShowFloatingOrb(s.preferences.showFloatingOrb !== false);
      if (Array.isArray(s?.conversations)) setConversations(s.conversations);
      if (Array.isArray(s?.sideflowChats)) setSideflowChats(s.sideflowChats);
      if (s?.activeSideflowChatByConversation) {
        setActiveSideflowChatByConversation(s.activeSideflowChatByConversation);
      }
      if (s?.extension) setExtensionConnected(Boolean(s.extension.connected));
    };

    if (window.electronAPI?.getDesktopState) {
      void window.electronAPI.getDesktopState().then((s) => {
        if (s) applyDesktopState(s);
      });
    }
    if (window.electronAPI?.onDesktopState) {
      cleanups.push(window.electronAPI.onDesktopState(applyDesktopState));
    }

    const modelsPromise = window.electronAPI?.getModelsState?.();
    if (modelsPromise) {
      void modelsPromise.then((state) => {
        if (state) setModelsState(state);
      });
    }
    if (window.electronAPI?.onModelsState) {
      cleanups.push(window.electronAPI.onModelsState((state) => setModelsState(state)));
    }

    if (window.electronAPI?.onOverlayMode) {
      cleanups.push(
        window.electronAPI.onOverlayMode(async (mode) => {
          if (mode === 'expanded') {
            const expansion = await window.electronAPI?.getExpansionInfo?.();
            if (expansion) setExpandOrigin({ originX: expansion.originX, originY: expansion.originY });
            await window.electronAPI?.prepareExpand?.();
            collapsingRef.current = false;
            setCollapsing(false);
            setOverlayMode('expanded');
          } else {
            // Route collapse (e.g. Ctrl+Q) through the gated reverse morph.
            collapseRef.current();
          }
        }),
      );
    }

    if (window.electronAPI?.onOverlayBoundsChanged) {
      cleanups.push(
        window.electronAPI.onOverlayBoundsChanged(() => {
          requestAnimationFrame(() => {
            const root = document.getElementById('root');
            if (!root) return;
            root.style.transform = 'translateZ(0)';
            requestAnimationFrame(() => {
              root.style.transform = '';
            });
          });
        }),
      );
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  // Drive the Electron window to match the React mode (skip the initial mount).
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    if (overlayMode === 'expanded') {
      window.electronAPI?.expandOverlay?.();
    } else {
      window.electronAPI?.collapseOverlay?.();
    }
  }, [overlayMode]);

  if (overlayMode === 'collapsed') {
    return (
      <div
        className="h-full w-full bg-transparent"
        onPointerDown={drag.handleStartDrag}
        onPointerMove={drag.handleMoveDrag}
        onPointerUp={drag.handleEndDrag}
        onPointerCancel={drag.handleEndDrag}
        onClickCapture={drag.onClickCapture}
      >
        <CollapsedOrb
          onExpandComplete={(info) => {
            setExpandOrigin(info);
            setOverlayMode('expanded');
          }}
        />
      </div>
    );
  }

  return (
    <ChatPanel
      dragHandlers={dragHandlers}
      onClickCapture={drag.onClickCapture}
      transformOrigin={expandOrigin}
      context={context}
      chatContextAvailable={chatContextAvailable}
      activeConversationId={activeConversationId}
      conversations={conversations}
      threads={threadsForActive}
      activeThreadId={activeThreadId}
      extensionConnected={extensionConnected}
      sourceGenerating={sourceGenerating}
      modelsState={modelsState}
      showFloatingOrb={showFloatingOrb}
      leaving={collapsing}
      onCollapse={collapse}
      onExitComplete={finalizeCollapse}
      assistant={assistant}
    />
  );
}
