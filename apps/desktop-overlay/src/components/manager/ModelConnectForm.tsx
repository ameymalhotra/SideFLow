import { useState } from 'react';
import { Button, Input, Select } from '../ui';
import { OllamaModelPicker } from './OllamaModelPicker';
import { Field } from './SettingsSection';

interface ModelConnectFormProps {
  desktopState: DesktopState;
  setDesktopState: (state: DesktopState) => void;
  reportError: (label: string, err: unknown) => void;
}

/**
 * Connect a model to a provider.
 *
 * Extracted for the same reason as ProviderKeyForm: Settings and onboarding
 * step 2 carried identical copies, and only the Settings one ever grew the
 * Ollama branch — so onboarding quietly asked people to type an Ollama model ID
 * by hand while Settings offered them a picker.
 */
export function ModelConnectForm({
  desktopState,
  setDesktopState,
  reportError,
}: ModelConnectFormProps) {
  const [providerId, setProviderId] = useState('openai');
  const [modelId, setModelId] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!providerId || !modelId.trim()) return;
    setBusy(true);
    try {
      const nextState = await window.electronAPI?.saveModel?.({
        providerId,
        modelId: modelId.trim(),
        label: label.trim() || modelId.trim(),
      });
      if (nextState) setDesktopState(nextState);
      setModelId('');
      setLabel('');
    } catch (e) {
      reportError('Save model failed', e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-group">
      <Field label="Provider">
        {(id) => (
          <Select id={id} value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            {desktopState.providerCatalog.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.label}
              </option>
            ))}
          </Select>
        )}
      </Field>

      {providerId === 'ollama' ? (
        <OllamaModelPicker
          connectedModels={desktopState.connectedModels}
          selectedModelId={desktopState.selectedModelId}
          onStateChange={setDesktopState}
          reportError={reportError}
        />
      ) : (
        <>
          <Field label="Model ID">
            {(id) => (
              <Input
                id={id}
                value={modelId}
                placeholder="gpt-4.1-mini"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setModelId(e.target.value)}
              />
            )}
          </Field>
          <Field label="Label">
            {(id) => (
              <Input
                id={id}
                value={label}
                placeholder="OpenAI reasoning"
                autoComplete="off"
                onChange={(e) => setLabel(e.target.value)}
              />
            )}
          </Field>
          <Button
            variant="primary"
            size="md"
            disabled={!modelId.trim() || busy}
            onClick={() => void save()}
          >
            Save model
          </Button>
        </>
      )}
    </div>
  );
}
