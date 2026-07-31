import { formatTimestamp } from '../../lib/format';
import { StatusDot, type StatusTone } from '../ui';
import { Mono, SettingsGroup } from './SettingsSection';

interface Props {
  desktopState: DesktopState;
  shortcutLabel: string;
}

export function extensionTone(extension: DesktopState['extension']): StatusTone {
  if (extension.connected) return 'ok';
  return extension.lastError ? 'error' : 'warn';
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-hair rounded-field border border-border bg-surface-1 p-group">
      <span className="font-mono text-mono-sm uppercase tracking-[0.05em] text-text-muted">
        {label}
      </span>
      <span className="truncate text-strong text-text-primary">{value}</span>
    </div>
  );
}

/**
 * Live bridge health. Four facts, then the last error if there is one — this is
 * the panel someone opens when the orb has stopped answering, so it leads with
 * state rather than with instructions.
 */
export function ExtensionDiagnostics({ desktopState, shortcutLabel }: Props) {
  const { extension } = desktopState;

  return (
    <div className="flex flex-col gap-block">
      <div className="flex items-center gap-pair rounded-field border border-border bg-surface-1 px-group py-pair">
        <StatusDot tone={extensionTone(extension)} />
        <span className="flex-1 text-label text-text-primary">
          {extension.connected ? 'Extension connected' : 'Waiting for the extension'}
        </span>
        <span className="font-mono text-mono-sm text-text-muted">
          last seen {formatTimestamp(extension.lastSeenAt)}
        </span>
      </div>

      <div className="grid gap-group sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="connection" value={extension.connected ? 'Connected' : 'Idle'} />
        <Stat label="clients" value={extension.clients} />
        <Stat label="last site" value={extension.lastSite?.toUpperCase() ?? 'None'} />
        <Stat label="last seen" value={formatTimestamp(extension.lastSeenAt)} />
      </div>

      {extension.lastError ? (
        <div
          role="alert"
          className="rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label leading-[18px] text-danger-hover"
        >
          {extension.lastError}
        </div>
      ) : null}

      <SettingsGroup label="Setup">
        <ol className="m-0 flex list-none flex-col gap-pair p-0 text-label leading-[18px] text-text-secondary">
          <li>1. Keep this app running so it can accept the local bridge connection.</li>
          <li>
            2. Build the extension with <Mono>npm run build:extension</Mono>, then load{' '}
            <Mono>apps/extension/dist/chrome-mv3</Mono> via chrome://extensions with Developer mode
            on.
          </li>
          <li>
            3. Open a conversation on ChatGPT, Claude or Gemini — the only sites SideFlow reads.
          </li>
          <li>
            4. Open the chat from the orb or with <Mono>{shortcutLabel}</Mono>.
          </li>
        </ol>
      </SettingsGroup>
    </div>
  );
}
