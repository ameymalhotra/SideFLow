import { motion } from 'framer-motion';
import { LayoutDashboard, Link2, Orbit } from 'lucide-react';
import { useState } from 'react';
import { formatTimestamp } from '../../lib/format';
import { useMotion } from '../../lib/motion';
import { Button, Card, cn, StatusDot } from '../ui';
import { extensionTone } from './ExtensionDiagnostics';
import { ModelConnectForm } from './ModelConnectForm';
import { ProviderKeyForm } from './ProviderKeyForm';
import { Mono, SettingsGroup } from './SettingsSection';
import type { OnboardingStep } from './types';

interface OnboardingProps {
  desktopState: DesktopState;
  setDesktopState: (state: DesktopState) => void;
  reportError: (label: string, err: unknown) => void;
}

const STEPS = [
  {
    title: 'How it works',
    body: 'Desktop app, browser extension, and floating orb working together.',
  },
  {
    title: 'Add provider & model',
    body: 'Store an API key and connect a model so SideFlow can answer.',
  },
  {
    title: 'Connect extension',
    body: 'Link the extension so SideFlow can read your active conversation.',
  },
] as const;

export function Onboarding({ desktopState, setDesktopState, reportError }: OnboardingProps) {
  const [step, setStep] = useState<OnboardingStep>(0);
  const [providerId, setProviderId] = useState('openai');
  const [baseUrl, setBaseUrl] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const { messageVariants } = useMotion();

  const setupChecks = {
    extensionConnected: desktopState.extension.connected,
    hasProviderKey: desktopState.providers.some((provider) => provider.keyConfigured),
    hasModel: desktopState.connectedModels.length > 0,
  };

  const launchOrbButtonLabel =
    desktopState.preferences?.showFloatingOrb !== false ? 'Focus orb' : 'Open chat';

  return (
    <div className="relative h-screen overflow-hidden bg-surface-0 font-sans text-text-primary">
      <span className="sf-grain" aria-hidden />

      <div className="relative mx-auto grid h-full max-w-[1320px] grid-cols-[380px_minmax(0,1fr)] gap-block px-block py-block">
        {/* ---- Progress rail ------------------------------------------ */}
        <section className="flex min-h-0 flex-col justify-between overflow-hidden rounded-card border border-border bg-surface-2 p-panel">
          <div className="flex flex-col gap-block">
            <div className="flex flex-col gap-group">
              <span className="font-mono text-caps uppercase text-text-muted">
                Welcome to SideFlow
              </span>
              <h1 className="m-0 max-w-[16ch] font-serif text-display text-text-primary">
                Set up in under a minute.
              </h1>
              <p className="m-0 max-w-[40ch] text-body text-text-secondary">
                The desktop app manages providers, keys, and the extension connection. The orb stays
                separate, for chat.
              </p>
            </div>

            <div className="flex flex-col gap-pair">
              {STEPS.map((entry, index) => {
                const active = index === step;
                const complete = index < step;
                return (
                  <div
                    key={entry.title}
                    className={cn(
                      'relative flex flex-col gap-hair rounded-field border p-group',
                      'transition-colors duration-tint ease-linear',
                      active
                        ? 'border-accent bg-surface-3'
                        : complete
                          ? 'border-border bg-surface-1'
                          : 'border-border-subtle bg-surface-1',
                    )}
                  >
                    {active ? (
                      <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
                    ) : null}
                    <div className="flex items-center gap-pair">
                      <span
                        className={cn(
                          'w-[14px] shrink-0 font-mono text-mono-sm',
                          complete ? 'text-success' : active ? 'text-accent' : 'text-text-muted',
                        )}
                      >
                        {complete ? '✓' : index + 1}
                      </span>
                      <span
                        className={cn(
                          'text-strong',
                          active || complete ? 'text-text-primary' : 'text-text-muted',
                        )}
                      >
                        {entry.title}
                      </span>
                    </div>
                    <span className="pl-block text-label leading-[18px] text-text-secondary">
                      {entry.body}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-pair">
            <Button
              variant="ghost"
              onClick={async () => {
                try {
                  const nextState = await window.electronAPI?.completeOnboarding?.({
                    skipped: true,
                  });
                  if (nextState) setDesktopState(nextState);
                } catch (e) {
                  reportError('Skip setup failed', e);
                }
              }}
            >
              Skip setup
            </Button>
            <span className="font-mono text-mono-sm text-text-muted">
              {step + 1} / {STEPS.length}
            </span>
          </div>
        </section>

        {/* ---- Step content ------------------------------------------- */}
        <section className="min-h-0 overflow-hidden rounded-card border border-border bg-surface-1 p-panel">
          <motion.div
            key={step}
            variants={messageVariants}
            initial="initial"
            animate="animate"
            className="sf-scrollbar flex h-full flex-col justify-between gap-section overflow-y-auto"
          >
            {step === 0 ? (
              <>
                <div className="flex flex-col gap-block">
                  <StepHeading n="Step 1" title="How SideFlow works" />
                  <div className="grid gap-group md:grid-cols-3">
                    <FeatureCard
                      icon={<LayoutDashboard size={16} strokeWidth={2} />}
                      title="Desktop app"
                      body="Stores keys, provider connections, synced chats, and extension health."
                    />
                    <FeatureCard
                      icon={<Link2 size={16} strokeWidth={2} />}
                      title="Browser extension"
                      body="Captures chat context from ChatGPT, Claude and Gemini, and streams it here."
                    />
                    <FeatureCard
                      icon={<Orbit size={16} strokeWidth={2} />}
                      title="Floating orb"
                      body="Your always-available SideFlow chat, floating above everything."
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button variant="primary" size="md" onClick={() => setStep(1)}>
                    Continue
                  </Button>
                </div>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <div className="flex flex-col gap-block">
                  <StepHeading n="Step 2" title="Add a provider and model" />
                  {failure ? (
                    <div
                      role="alert"
                      className="rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label text-danger-hover"
                    >
                      {failure}
                    </div>
                  ) : null}
                  <div className="grid gap-block md:grid-cols-2">
                    <SettingsGroup label="Provider key">
                      <div className="rounded-field border border-border bg-surface-2 p-group">
                        {/* Same component Settings uses — these two forms were
                            duplicates, and only the Settings copy ever got
                            fixes. */}
                        <ProviderKeyForm
                          providerCatalog={desktopState.providerCatalog}
                          setDesktopState={setDesktopState}
                          onSaveFailure={setFailure}
                          reportError={reportError}
                          providerId={providerId}
                          setProviderId={setProviderId}
                          baseUrl={baseUrl}
                          setBaseUrl={setBaseUrl}
                          submitLabel="Save provider key"
                        />
                      </div>
                    </SettingsGroup>
                    <SettingsGroup label="Model connection">
                      <div className="rounded-field border border-border bg-surface-2 p-group">
                        <ModelConnectForm
                          desktopState={desktopState}
                          setDesktopState={setDesktopState}
                          reportError={reportError}
                        />
                      </div>
                    </SettingsGroup>
                  </div>
                  <ChecklistStrip checks={setupChecks} />
                </div>
                <div className="flex items-center justify-between">
                  <Button variant="ghost" onClick={() => setStep(0)}>
                    Back
                  </Button>
                  <Button variant="primary" size="md" onClick={() => setStep(2)}>
                    Continue
                  </Button>
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <div className="flex flex-col gap-block">
                  <StepHeading n="Step 3" title="Connect the extension" />
                  <p className="m-0 max-w-[62ch] text-body text-text-secondary">
                    Keep this app open, then load the browser extension and open a conversation on
                    ChatGPT, Claude or Gemini. Those three sites are the only ones SideFlow reads.
                  </p>

                  <Card>
                    <div className="flex flex-col gap-group">
                      <div className="flex items-center gap-pair">
                        <StatusDot tone={extensionTone(desktopState.extension)} />
                        <span className="flex-1 text-strong text-text-primary">
                          {desktopState.extension.connected
                            ? 'Extension connected'
                            : 'Waiting for the extension'}
                        </span>
                        <span className="font-mono text-mono-sm text-text-muted">
                          {formatTimestamp(desktopState.extension.lastSeenAt)}
                        </span>
                      </div>
                      <p className="m-0 text-label leading-[18px] text-text-secondary">
                        Build it with <Mono>npm run build:extension</Mono>, then load{' '}
                        <Mono>apps/extension/dist/chrome-mv3</Mono> via chrome://extensions with
                        Developer mode on. It connects over Chrome Native Messaging; this app also
                        listens on <Mono>ws://127.0.0.1:9847</Mono> for the local bridge.
                      </p>
                      {desktopState.extension.lastError ? (
                        <div className="rounded-field border border-danger-border bg-danger-quietBg px-group py-pair text-label text-danger-hover">
                          {desktopState.extension.lastError}
                        </div>
                      ) : null}
                    </div>
                  </Card>

                  <ChecklistStrip checks={setupChecks} />
                </div>
                <div className="flex items-center justify-between">
                  <Button variant="ghost" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <div className="flex items-center gap-pair">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => void window.electronAPI?.launchOrb?.()}
                    >
                      {launchOrbButtonLabel}
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      onClick={async () => {
                        try {
                          const nextState = await window.electronAPI?.completeOnboarding?.({
                            skipped: false,
                          });
                          if (nextState) setDesktopState(nextState);
                        } catch (e) {
                          reportError('Finish setup failed', e);
                        }
                      }}
                    >
                      Finish setup
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </motion.div>
        </section>
      </div>
    </div>
  );
}

function StepHeading({ n, title }: { n: string; title: string }) {
  return (
    <div className="flex flex-col gap-hug">
      <span className="font-mono text-caps uppercase text-text-muted">{n}</span>
      <h2 className="m-0 text-title text-text-primary">{title}</h2>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <Card>
      <div className="flex flex-col gap-pair">
        <span className="grid h-md w-md place-items-center rounded-control border border-border bg-surface-1 text-accent">
          {icon}
        </span>
        <span className="text-strong text-text-primary">{title}</span>
        <span className="text-label leading-[18px] text-text-secondary">{body}</span>
      </div>
    </Card>
  );
}

function ChecklistStrip({
  checks,
}: {
  checks: { extensionConnected: boolean; hasProviderKey: boolean; hasModel: boolean };
}) {
  const items = [
    { done: checks.hasProviderKey, label: 'Provider key', yes: 'saved', no: 'missing' },
    { done: checks.hasModel, label: 'Model', yes: 'connected', no: 'missing' },
    { done: checks.extensionConnected, label: 'Extension', yes: 'connected', no: 'not yet' },
  ];

  return (
    <div className="grid gap-pair md:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-center gap-pair rounded-field border border-border bg-surface-2 px-group py-pair"
        >
          <StatusDot tone={item.done ? 'ok' : 'off'} />
          <span className="flex-1 text-label text-text-primary">{item.label}</span>
          <span className="font-mono text-mono-sm text-text-muted">
            {item.done ? item.yes : item.no}
          </span>
        </div>
      ))}
    </div>
  );
}
