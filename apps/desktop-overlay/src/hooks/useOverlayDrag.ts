import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

type CaptureTarget = EventTarget & {
  setPointerCapture?: (id: number) => void;
  releasePointerCapture?: (id: number) => void;
};

/**
 * Drag-to-move for the frameless overlay window. Translates pointer movement
 * into `moveOverlay` calls (RAF-throttled) and suppresses the click that would
 * otherwise fire after a drag. Lifted verbatim from OverlayApp.
 */
export function useOverlayDrag(overlayMode: 'collapsed' | 'expanded') {
  const dragMoveRafRef = useRef<number | null>(null);
  const pendingMoveRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const draggingRef = useRef<{
    pointerId: number;
    startScreenX: number;
    startScreenY: number;
    startWindowX: number;
    startWindowY: number;
    didMove: boolean;
    captureTarget: CaptureTarget | null;
  } | null>(null);

  useEffect(
    () => () => {
      if (dragMoveRafRef.current != null) cancelAnimationFrame(dragMoveRafRef.current);
    },
    [],
  );

  const handleStartDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if (overlayMode === 'expanded') {
        const target = e.target as HTMLElement;
        if (target.closest('button, textarea, a, input')) return;
        if (target.closest('[data-message-bubble]')) return;
        if (target.closest('[data-no-window-drag]')) return;
      } else if (overlayMode !== 'collapsed') {
        return;
      }
      draggingRef.current = {
        pointerId: e.pointerId,
        startScreenX: e.screenX,
        startScreenY: e.screenY,
        startWindowX: window.screenX,
        startWindowY: window.screenY,
        didMove: false,
        captureTarget: e.target as CaptureTarget,
      };
      draggingRef.current.captureTarget?.setPointerCapture?.(e.pointerId);
    },
    [overlayMode],
  );

  const flushPendingMove = useCallback(() => {
    dragMoveRafRef.current = null;
    const p = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (!p) return;
    void window.electronAPI?.moveOverlay?.(p.x, p.y);
  }, []);

  const handleMoveDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = draggingRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const deltaX = e.screenX - drag.startScreenX;
      const deltaY = e.screenY - drag.startScreenY;
      if (!drag.didMove && (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3)) {
        drag.didMove = true;
      }
      pendingMoveRef.current = {
        x: drag.startWindowX + deltaX,
        y: drag.startWindowY + deltaY,
      };
      if (dragMoveRafRef.current == null) {
        dragMoveRafRef.current = requestAnimationFrame(flushPendingMove);
      }
    },
    [flushPendingMove],
  );

  const handleEndDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (dragMoveRafRef.current != null) {
      cancelAnimationFrame(dragMoveRafRef.current);
      dragMoveRafRef.current = null;
    }
    const p = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (p) {
      void window.electronAPI?.moveOverlay?.(p.x, p.y);
    }
    draggingRef.current = null;
    drag.captureTarget?.releasePointerCapture?.(e.pointerId);
    if (drag.didMove) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
    window.electronAPI?.saveOverlayPosition?.();
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (!suppressClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return { handleStartDrag, handleMoveDrag, handleEndDrag, onClickCapture };
}
