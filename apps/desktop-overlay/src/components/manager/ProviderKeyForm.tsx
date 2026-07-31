import { useState } from 'react';
import { Button, Input, Select } from '../ui';
import { Field } from './SettingsSection';

interface ProviderKeyFormProps {
  providerCatalog: DesktopState['providerCatalog'];
  setDesktopState: (state: DesktopState) => void;
  /** Surfaced when the main process refuses the save (usually a locked keychain). */
  onSaveFailure: (message: string) => void;
  reportError: (label: string, err: unknown) => void;
  /** Preselect a provider — the Settings list pencil sets this. */
  providerId: string;
  setProviderId: (id: string) => void;
  baseUrl: string;
  setBaseUrl: (url: string) => void;
  submitLabel?: string;
}

/**
 * The provider / API-key / base-URL form.
 *
 * One component, two callers: the Settings provider panel and onboarding step 2.
 * Those were byte-for-byte duplicates down to the "allow saving with either a
 * key or just a base URL" branch, which meant every fix to one silently left
 * the other wrong.
 *
 * The save path is unchanged: no key and no base URL is a no-op; base URL alone
 * goes through setProviderConfig; a key goes through saveApiKey, whose failure
 * is reported rather than swallowed, because a failed save that clears the field
 * looks exactly like a successful one.
 */
export function ProviderKeyForm({
  providerCatalog,
  setDesktopState,
  onSaveFailure,
  reportError,
  providerId,
  setProviderId,
  baseUrl,
  setBaseUrl,
  submitLabel = 'Save key securely',
}: ProviderKeyFormProps) {
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!providerId) return;
    const key = apiKey.trim();
    const url = baseUrl.trim();
    // Allow saving with either a key or just a base URL. Ollama and Custom need
    // no key at all, and requiring one made a custom endpoint impossible to set.
    if (!key && !url) return;
    setBusy(true);
    try {
      if (!key) {
        const nextState = await window.electronAPI?.setProviderConfig?.({
          providerId,
          apiBaseUrl: url,
        });
        if (nextState) setDesktopState(nextState);
        return;
      }
      const outcome = await window.electronAPI?.saveApiKey?.({
        providerId,
        apiKey: key,
        apiBaseUrl: url,
      });
      if (outcome?.state) setDesktopState(outcome.state);
      // Saving can genuinely fail — most often because the OS keychain is
      // unavailable. Say so instead of clearing the field and showing "Missing".
      if (outcome && !outcome.result.ok) {
        onSaveFailure(outcome.result.message ?? 'Could not save the API key.');
        return;
      }
      setApiKey('');
    } catch (e) {
      reportError('Save API key failed', e);
    } finally {
      setBusy(false);
    }
  };

  const canSave = Boolean(apiKey.trim() || baseUrl.trim());

  return (
    <div className="flex flex-col gap-group">
      <Field label="Provider">
        {(id) => (
          <Select id={id} value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {providerCatalog.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="API key">
        {(id) => (
          <Input
            id={id}
            type="password"
            value={apiKey}
            placeholder="sk-…"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setApiKey(e.target.value)}
          />
        )}
      </Field>

      <Field label="Base URL">
        {(id) => (
          <Input
            id={id}
            value={baseUrl}
            placeholder="Optional override"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        )}
      </Field>

      <Button variant="primary" size="md" disabled={!canSave || busy} onClick={() => void save()}>
        {submitLabel}
      </Button>
    </div>
  );
}
