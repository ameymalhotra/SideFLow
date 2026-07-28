import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ExpansionOrigin, OverlayShell } from './components/overlay/OverlayShell';
import { useAssistantStream } from './hooks/useAssistantStream';
import { useOverlayDrag } from './hooks/useOverlayDrag';

const DEFAULT_EXPANSION = { orbLeft: 36, orbTop: 36, originX: 50, originY: 50 };

/** Wait two animation frames so a just-committed layout change has painted. */
function nextTwoFrames() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export default function OverlayApp() {
  const [overlayMode, setOverlayMode] = useState<'collapsed' | 'expanded'>('collapsed');
  const [expandOrigin, setExpandOrigin] = useState<ExpansionOrigin>({
    originX: 50,
    originY: 50,
  });
  const [context, setContext] = useState('Waiting for extension context');
  const [chatContextAvailable, setChatContextAvailable] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<CapturedConversation[]>([]);
  const [sideflowChats, setSideflowChats] = useState<SideflowChat[]>([]);
  const [activeSideflowChatByConversation, setActiveSideflowChatByConversation] = useState<
    Record<string, string>
  >({});
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [modelsState, setModelsState] = useState<ModelsState>({
    models: [],
    selectedId: null,
  });
  const [showFloatingOrb, setShowFloatingOrb] = useState(true);
  const [scrapeQuality, setScrapeQuality] = useState<ScrapeQuality>('primary');
  const [toggleShortcut, setToggleShortcut] = useState('CommandOrControl+Shift+Space');
  const [collapsing, setCollapsing] = useState(false);
  const [pinnedOrb, setPinnedOrb] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const drag = useOverlayDrag(overlayMode);

  // Mirror of overlayMode readable inside stable callbacks without re-subscribing.
  const overlayModeRef = useRef(overlayMode);
  overlayModeRef.current = overlayMode;
  const openingRef = useRef(false);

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
    return (
      activeSideflowChatByConversation[activeConversationId] ?? threadsForActive[0]?.id ?? null
    );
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
    setPinnedOrb(null);
    setOverlayMode('collapsed');
  }, []);

  // Grow the window first, pin the collapsed circle at the orb's spot inside the
  // now-larger window, then flip to expanded so the panel morphs straight out of
  // the orb. Shared by click-to-open and the Ctrl+Q / focusOrb IPC path.
  const expand = useCallback(async () => {
    if (openingRef.current) return;
    // Already expanded: still acknowledge, so main can reconcile if it thinks
    // otherwise. Silently returning here is what used to let the two desync.
    if (overlayModeRef.current === 'expanded') {
      window.electronAPI?.expandOverlay?.();
      return;
    }
    openingRef.current = true;
    try {
      const info = (await window.electronAPI?.getExpansionInfo?.()) ?? DEFAULT_EXPANSION;
      setExpandOrigin({ originX: info.originX, originY: info.originY });
      collapsingRef.current = false;
      setCollapsing(false);

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // No prepareExpand round-trip: main resizes the window before it notifies
      // us, so the large window is already in place.
      if (!reduced) {
        setPinnedOrb({ left: info.orbLeft, top: info.orbTop });
        await nextTwoFrames();
      }
      setOverlayMode('expanded');
    } finally {
      openingRef.current = false;
    }
  }, []);

  const expandRef = useRef(expand);
  expandRef.current = expand;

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
    const active =
      conversations.find((c) => c.id === activeConversationId) ?? conversations[0] ?? null;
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
          setScrapeQuality(data.scrapeQuality ?? 'primary');
          if (data.activeConversationId !== undefined) {
            setActiveConversationId(data.activeConversationId ?? null);
          }
        }),
      );
    }

    const applyDesktopState = (s: DesktopState) => {
      if (s?.preferences) {
        setShowFloatingOrb(s.preferences.showFloatingOrb !== false);
        // Prefer the accelerator that actually registered over the stored
        // preference, so the hint never advertises a dead shortcut.
        setToggleShortcut(s.runtime?.shortcut.accelerator ?? s.preferences.toggleShortcut);
      }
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
        window.electronAPI.onOverlayMode((mode) => {
          if (mode === 'expanded') {
            // Same gated grow→pin→morph path as click-to-open.
            void expandRef.current();
          } else {
            // Route collapse (e.g. Ctrl+Q) through the gated reverse morph.
            collapseRef.current();
          }
        }),
      );
    }

    if (window.electronAPI?.onOverlayBoundsChanged) {
      cleanups.push(
        window.electronAPI.onOverlayBoundsChanged((payload) => {
          // Main is authoritative for the mode. If we disagree, adopt its view
          // rather than leaving the window and the UI in different states.
          if (payload?.mode && payload.mode !== overlayModeRef.current) {
            if (payload.mode === 'expanded') void expandRef.current();
            else collapseRef.current();
          }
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

  return (
    <OverlayShell
      mode={overlayMode}
      leaving={collapsing}
      transformOrigin={expandOrigin}
      pinnedOrb={pinnedOrb}
      dragHandlers={dragHandlers}
      onClickCapture={drag.onClickCapture}
      onOpen={() => void expand()}
      onExitComplete={finalizeCollapse}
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
      toggleShortcut={toggleShortcut}
      scrapeQuality={scrapeQuality}
      onCollapse={collapse}
      assistant={assistant}
    />
  );
}
