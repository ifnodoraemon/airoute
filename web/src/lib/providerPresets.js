// Provider onboarding templates.
//
// Extracted from App.jsx, where a 198-line switch of literals sat in the middle of
// the component. It is data plus a merge, so it belongs on its own and can be
// exercised without rendering anything.
//
// A preset never invents a credential or an endpoint: it fills in the model list
// and protocol set for a known provider, and keeps whatever base_url and api_key
// the operator has already typed.

import { ALL_PROTOCOLS, PROVIDER_PRESETS } from './providerPresetCatalog';

export { ALL_PROTOCOLS, PROVIDER_PRESETS } from './providerPresetCatalog';

// A blank channel, as the create form starts and as the form resets after a save.
export function emptyChannel() {
  return {
    name: '',
    type: 'openai',
    base_url: '',
    // The form never carries an existing credential: `api_key` holds only a value
    // the operator typed in this session, and `api_key_configured` says whether the
    // channel already has one on the server (so "leave blank" means "keep it").
    api_key: '',
    api_key_configured: false,
    priority: 1,
    weight: 10,
    timeout_seconds: 60,
    max_concurrency: 0,
    queue_limit: 0,
    queue_wait_seconds: 0,
    models_str: '',
    mapping_rules: [],
    model_capabilities: {},
    protocols: [...ALL_PROTOCOLS],
  };
}

/**
 * Merges a preset onto the channel currently in the form.
 *
 * The operator's own endpoint and credential are preserved: a preset supplies the
 * model list and protocol set for a provider, not the connection details.
 *
 * @returns {{ channel: object, messageZh: string, messageEn: string } | null}
 *          null when the key is unknown, so the caller can do nothing.
 */
export function buildPresetChannel(key, previous) {
  const preset = PROVIDER_PRESETS[key];
  if (!preset) return null;

  const next = { ...previous, ...preset.patch };
  // Keep whatever the operator already typed for the connection.
  next.base_url = previous.base_url || preset.patch.base_url || '';
  next.api_key = previous.api_key || preset.patch.api_key || '';
  if (preset.keepModels) next.models_str = previous.models_str || '';
  return { channel: next, messageZh: preset.zh, messageEn: preset.en };
}
