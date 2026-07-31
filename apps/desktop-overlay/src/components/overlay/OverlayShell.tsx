import { type PointerEvent as ReactPointerEvent, useLayoutEffect, useRef } from 'react';
import { cn } from '../ui';
import { ORB_LABEL, ORB_SURFACE, OrbMark, orbStateFrom } from './OverlayOrb';
import { PanelContent, type PanelContentProps } from './PanelContent';

export type ExpansionOrigin = { originX: number; originY: number };

interface DragHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => void;
}

interface OverlayShellProps extends PanelContentProps {
  mode: 'collapsed' | 'expanded';
  leaving: boolean;
  /** Origin the panel grows out of, as % of the panel box (from getExpansionInfo). */
  transformOrigin: ExpansionOrigin;
  /** While expanding, pins the collapsed circle at the orb's px offset inside the
   *  grown window so it doesn't jump to window-center; null = centered (at rest). */
  pinnedOrb: { left: number; top: number } | null;
  dragHandlers: DragHandlers;
  onClickCapture: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onExitComplete: () => void;
}

/**
 * One persistent element that is the orb when collapsed and the panel when
 * expanded. The node never unmounts across a collapse/expand — only its classes
 * and inner content toggle — so there's no orb→panel handoff seam.
 *
 * The expansion mechanism is deliberately untouched by the design-system pass:
 * the class names, keyframes, clip-path, transform-origin and pinned-orb offsets
 * are load-bearing and are being reworked separately. Only the surfaces inside
 * changed — the glass/liquid/blur stack is gone, because v2 has no gradients, no
 * blur and no shadows: a panel is a flat surface with a 1px hairline.
 */
export function OverlayShell({
  mode,
  leaving,
  transformOrigin,
  pinnedOrb,
  dragHandlers,
  onClickCapture,
  onOpen,
  onExitComplete,
  ...panelProps
}: OverlayShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const collapsed = mode === 'collapsed';

  const lastMessage = panelProps.assistant.messages[panelProps.assistant.messages.length - 1];
  const orbState = orbStateFrom({
    extensionConnected: panelProps.extensionConnected,
    isStreaming: panelProps.assistant.isStreaming,
    hasError: Boolean(lastMessage?.error),
    chatContextAvailable: panelProps.chatContextAvailable,
  });

  // The exit morph is a class toggle on this same (persistent) element. Swapping
  // animation-name on an element whose previous animation finished with `fill:
  // both` doesn't reliably restart the keyframes, so force a clean restart (none
  // → reflow → release) whenever `leaving` flips on.
  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el || !leaving) return;
    el.style.animationName = 'none';
    void el.offsetWidth;
    el.style.animationName = '';
  }, [leaving]);

  const className =
    'overlay-shell overflow-hidden bg-transparent' +
    (collapsed ? ' overlay-shell--collapsed' : ' overlay-shell--expanded') +
    (leaving ? ' overlay-shell--leaving' : '');

  return (
    <div
      ref={shellRef}
      className={className}
      role={collapsed ? 'button' : undefined}
      tabIndex={collapsed ? 0 : undefined}
      aria-label={collapsed ? ORB_LABEL[orbState] : undefined}
      style={
        {
          transformOrigin: `${transformOrigin.originX}% ${transformOrigin.originY}%`,
          '--sf-orb-x': `${transformOrigin.originX}%`,
          '--sf-orb-y': `${transformOrigin.originY}%`,
          '--orb-left': pinnedOrb ? `${pinnedOrb.left}px` : undefined,
          '--orb-top': pinnedOrb ? `${pinnedOrb.top}px` : undefined,
        } as React.CSSProperties
      }
      onPointerDown={dragHandlers.onPointerDown}
      onPointerMove={dragHandlers.onPointerMove}
      onPointerUp={dragHandlers.onPointerUp}
      onPointerCancel={dragHandlers.onPointerCancel}
      onClickCapture={onClickCapture}
      onClick={collapsed ? () => onOpen() : undefined}
      onKeyDown={
        collapsed
          ? (e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onOpen();
            }
          : undefined
      }
      onAnimationEnd={(e) => {
        if (
          leaving &&
          e.target === e.currentTarget &&
          (e.animationName === 'sf-panel-out' || e.animationName === 'cloud-exit-fade')
        ) {
          onExitComplete();
        }
      }}
    >
      <div
        className={cn(
          'overlay-surface relative h-full w-full overflow-hidden border',
          'transition-colors duration-tint ease-linear',
          collapsed
            ? cn('grid place-items-center', ORB_SURFACE[orbState])
            : 'flex flex-col bg-surface-1 border-border-strong',
        )}
      >
        <span className="sf-grain" aria-hidden />
        {collapsed ? (
          <div className="relative z-10 grid h-full w-full place-items-center">
            <OrbMark state={orbState} />
          </div>
        ) : (
          <PanelContent {...panelProps} />
        )}
      </div>
    </div>
  );
}
