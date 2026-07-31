import { type ReactNode, useId } from 'react';
import { cn } from '../ui';

/**
 * The shapes every settings section is built from. Before this each section
 * invented its own card radius, padding, title size and description colour, so
 * a flat list of options had no visual hierarchy to read.
 *
 * Spacing follows the spec's rhythm and keeps its deliberate off-grid steps:
 * `gap-block` (20px) between cards inside a group, `gap-section` (56px) between
 * groups. 24 read as loose and 48 read as another block, which is exactly why
 * those two steps are off the 8pt grid.
 */

interface SectionProps {
  title: string;
  description?: ReactNode;
  /** Right-aligned control in the header, e.g. a "Test all" button. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function SettingsSection({ title, description, action, children, className }: SectionProps) {
  return (
    <section
      className={cn('rounded-card border border-border bg-surface-2 p-panel', className)}
      aria-label={title}
    >
      <div className="flex items-start justify-between gap-group">
        <div className="flex min-w-0 flex-col gap-hug">
          <h3 className="m-0 text-heading text-text-primary">{title}</h3>
          {description ? (
            <p className="m-0 max-w-[80ch] text-label leading-[18px] text-text-secondary">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-block flex flex-col gap-block">{children}</div>
    </section>
  );
}

/** A labelled sub-group inside a section. Caps label, then the content. */
export function SettingsGroup({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-pair">
      <div className="flex items-baseline gap-pair">
        <span className="font-mono text-caps uppercase text-text-muted">{label}</span>
        {hint ? <span className="text-label text-text-muted">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

/**
 * One option: name and explanation on the left, the control on the right. The
 * control column does not stretch, so a row of toggles lines up down the page
 * regardless of how long each description runs.
 */
export function SettingRow({
  label,
  description,
  control,
  htmlFor,
}: {
  label: string;
  description?: ReactNode;
  control: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-block">
      <div className="flex min-w-0 flex-col gap-hair">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-strong text-text-primary">
            {label}
          </label>
        ) : (
          <span className="text-strong text-text-primary">{label}</span>
        )}
        {description ? (
          <span className="max-w-[70ch] text-label leading-[18px] text-text-secondary">
            {description}
          </span>
        ) : null}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

/**
 * Rare options, folded away. The reference keeps these visible but closed —
 * discoverable without competing with the settings people actually change.
 */
export function AdvancedDisclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group rounded-field border border-border-subtle bg-surface-1">
      <summary
        className={cn(
          'flex h-md cursor-pointer list-none items-center gap-pair px-group',
          'text-label text-text-secondary outline-none transition-colors duration-tint ease-linear',
          'hover:text-text-primary focus-visible:text-text-primary',
        )}
      >
        <span className="font-mono text-mono-sm text-text-muted transition-transform duration-tint group-open:rotate-90">
          ›
        </span>
        {label}
      </summary>
      <div className="flex flex-col gap-block border-t border-border-subtle p-group">
        {children}
      </div>
    </details>
  );
}

/**
 * A labelled form control. The label is wired with htmlFor/id rather than by
 * nesting: the controls are components, so a wrapping <label> gives the browser
 * nothing to associate and screen readers announce the field unlabelled.
 */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-hair">
      <label htmlFor={id} className="text-label text-text-secondary">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** A short inline code token, e.g. a file name or an env var. */
export function Mono({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-dot bg-surface-3 px-hair py-[1px] font-mono text-mono text-text-primary">
      {children}
    </code>
  );
}
