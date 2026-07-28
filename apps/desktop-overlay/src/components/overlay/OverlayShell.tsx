import { type PointerEvent as ReactPointerEvent, useLayoutEffect, useRef } from 'react';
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

/** The SideFlow mark shown while collapsed. */
function OrbGlyph() {
  return (
    <svg
      className="overlay-orb-glyph"
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <defs>
        <linearGradient
          id="collapsed-orb-glow"
          x1="12"
          y1="8"
          x2="36"
          y2="42"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="hsl(211, 92%, 64%)" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="hsl(211, 92%, 60%)" stopOpacity="0.8" />
          <stop offset="1" stopColor="hsl(211, 92%, 66%)" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient
          id="collapsed-orb-ring"
          x1="24"
          y1="4"
          x2="24"
          y2="44"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="hsl(211, 92%, 64%)" stopOpacity="0.32" />
          <stop offset="1" stopColor="hsl(211, 92%, 60%)" stopOpacity="0.08" />
        </linearGradient>
        <radialGradient
          id="collapsed-orb-core"
          cx="24"
          cy="22"
          r="14"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="hsl(211, 92%, 60%)" stopOpacity="0.1" />
          <stop offset="1" stopColor="transparent" />
        </radialGradient>
        <linearGradient
          id="collapsed-orb-reflect"
          x1="14"
          y1="10"
          x2="32"
          y2="30"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="rgba(255,255,255,0.16)" />
          <stop offset="0.5" stopColor="rgba(255,255,255,0.03)" />
          <stop offset="1" stopColor="transparent" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="22" r="14" fill="url(#collapsed-orb-core)" />
      <ellipse cx="22" cy="18" rx="10" ry="7" fill="url(#collapsed-orb-reflect)" />
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke="url(#collapsed-orb-ring)"
        strokeWidth="0.75"
        opacity="0.9"
      />
      <path
        d="M14 28c4-8 10-12 16-12 4 0 7 2 9 5"
        stroke="url(#collapsed-orb-glow)"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 22c3.5-5 8.5-8 14-8 6 0 11 3.5 14 9"
        stroke="url(#collapsed-orb-glow)"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <path
        d="M18 34c5-3 10-4 15-2.5"
        stroke="url(#collapsed-orb-glow)"
        strokeWidth="1.05"
        strokeLinecap="round"
        opacity="0.5"
      />
    </svg>
  );
}

/**
 * One persistent element that is the orb when collapsed and the glass card when
 * expanded. The node never unmounts across a collapse/expand — only its classes
 * and inner content toggle — so there's no orb→panel handoff seam. The glass
 * surface (background layers) is shared by both states; only the content inside
 * (orb glyph vs. chat UI) is conditionally rendered.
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
      aria-label={collapsed ? 'Open SideFlow' : undefined}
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
      <div className="glass-shadow-stack overlay-surface relative h-full w-full overflow-hidden">
        <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(145deg,var(--sf-surface-1),var(--sf-surface-2))]" />
        <div className="liquid-layer pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <div className="transform-gpu absolute -left-20 -top-24 h-[300px] w-[300px] rounded-full bg-gradient-to-br from-[hsla(211,92%,62%,0.08)] via-[hsla(211,92%,58%,0.045)] to-transparent blur-[72px] animate-fluid-mesh animate-drift-slower bg-[length:200%_200%] liquid-blob-screen will-change-transform" />
          <div className="transform-gpu absolute -bottom-28 right-[-72px] h-[320px] w-[320px] rounded-full bg-gradient-to-br from-[hsla(211,92%,60%,0.06)] via-[hsla(211,92%,66%,0.035)] to-transparent blur-[78px] animate-fluid-mesh animate-drift-reverse bg-[length:205%_205%] liquid-blob-screen will-change-transform" />
        </div>
        <div className="transform-gpu pointer-events-none absolute inset-0 rounded-[inherit] bg-white/[0.05] backdrop-blur-[var(--sf-blur-panel)] saturate-[118%]" />
        <div className="glass-reflect-top pointer-events-none absolute inset-0 rounded-[inherit] opacity-50 animate-glass-sheen" />
        <div className="pointer-events-none absolute inset-0 rounded-[inherit] border border-white/20" />

        {collapsed ? (
          <div className="relative z-10 grid h-full w-full place-items-center">
            <OrbGlyph />
          </div>
        ) : (
          <PanelContent {...panelProps} />
        )}
      </div>
    </div>
  );
}
