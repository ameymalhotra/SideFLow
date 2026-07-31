import { motion } from 'framer-motion';
import { useMotion } from '../../lib/motion';
import { cn } from '../ui';

/** The orb carries exactly one thing: what SideFlow is currently doing. */
export type OrbState = 'disconnected' | 'error' | 'working' | 'synced' | 'idle';

/**
 * Surface and hairline per state. The reference gives the orb a flat fill, a 1px
 * border and a dot — no glow, no gradient, no badge, no count.
 */
export const ORB_SURFACE: Record<OrbState, string> = {
  disconnected: 'bg-surface-1 border-border',
  error: 'bg-danger-quietBg border-danger',
  working: 'bg-surface-2 border-accent',
  synced: 'bg-surface-2 border-accent',
  idle: 'bg-surface-2 border-border-strong',
};

const ORB_DOT: Record<OrbState, string> = {
  disconnected: 'bg-text-faint',
  error: 'bg-danger',
  working: 'bg-accent',
  synced: 'bg-accent',
  idle: 'bg-text-muted',
};

export const ORB_LABEL: Record<OrbState, string> = {
  disconnected: 'SideFlow — browser bridge not connected',
  error: 'SideFlow — last request failed',
  working: 'SideFlow — working',
  synced: 'SideFlow — conversation synced',
  idle: 'SideFlow',
};

export function orbStateFrom({
  extensionConnected,
  isStreaming,
  hasError,
  chatContextAvailable,
}: {
  extensionConnected: boolean;
  isStreaming: boolean;
  hasError: boolean;
  chatContextAvailable: boolean;
}): OrbState {
  if (!extensionConnected) return 'disconnected';
  if (isStreaming) return 'working';
  if (hasError) return 'error';
  return chatContextAvailable ? 'synced' : 'idle';
}

/**
 * The mark shown inside the orb. A 10px dot at rest; while working it becomes
 * the three-dot cadence from the reference, each dot on the same 1 → 0.32 → 1
 * pulse the busy status dot uses, staggered so the group reads as progress.
 */
export function OrbMark({ state }: { state: OrbState }) {
  const { orbPulse } = useMotion();

  if (state === 'working') {
    return (
      <div className="flex items-center gap-hug">
        {[0, 0.15, 0.3].map((delay) => (
          <motion.span
            key={delay}
            className="block h-[4px] w-[4px] rounded-full bg-accent"
            animate={orbPulse.animate}
            transition={{ ...orbPulse.transition, delay }}
          />
        ))}
      </div>
    );
  }

  return <span className={cn('block h-[10px] w-[10px] rounded-full', ORB_DOT[state])} />;
}

/**
 * A self-contained orb at its docked size, for proof sheets. The real collapsed
 * orb takes its geometry from `.overlay-shell--collapsed`, which is positioned
 * and clipped by the expansion mechanism and cannot be rendered inline.
 */
export function OrbPreview({ state }: { state: OrbState }) {
  return (
    <div
      className={cn(
        'grid h-orb w-[72px] place-items-center rounded-full border',
        ORB_SURFACE[state],
      )}
    >
      <OrbMark state={state} />
    </div>
  );
}
