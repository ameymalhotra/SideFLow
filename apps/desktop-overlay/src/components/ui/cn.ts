/**
 * Minimal className joiner. Filters falsy values so callers can write
 * cn('base', condition && 'variant', props.className). No dependency on
 * clsx/tailwind-merge — the primitives layer keeps its class strings
 * non-overlapping, so a plain join is sufficient.
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
