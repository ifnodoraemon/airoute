export const DEFAULT_THINKING_POLICY = {
  default_mode: 'auto',
  default_effort: '',
  allowed_modes: null,
  allowed_efforts: null,
};

const addTrimmed = (set, value) => {
  const trimmed = (value || '').trim();
  if (trimmed) set.add(trimmed);
};

export function getChannelModels(ch) {
  if (!ch) return [];
  const set = new Set();
  if (Array.isArray(ch.models)) {
    ch.models.forEach((m) => addTrimmed(set, m));
  } else if (typeof ch.models === 'string') {
    ch.models.split(',').forEach((s) => addTrimmed(set, s));
  }
  if (typeof ch.models_str === 'string') {
    ch.models_str.split(',').forEach((s) => addTrimmed(set, s));
  }
  if (ch.model_mapping && typeof ch.model_mapping === 'object') {
    Object.entries(ch.model_mapping).forEach(([k, v]) => {
      if (v && typeof v === 'string' && v.trim()) set.add(v.trim());
      else if (k && typeof k === 'string' && k.trim()) set.add(k.trim());
    });
  }
  return Array.from(set);
}

export function mapInitialProviders(modelRoute) {
  return (modelRoute?.providers || []).map((p) => ({
    channel_id: p.channel_id,
    channel_name: p.channel_name,
    channel_type: p.channel_type,
    thinking: p.thinking,
    priority: p.priority ?? 1,
    // Preserve a real weight (including 0 / small values); `|| 50` would rewrite falsy weights.
    weight: p.weight ?? 50,
    mapped_model: p.mapped_model || modelRoute?.model || '',
  }));
}

export function pickDefaultChannelModel(chModels, modelName) {
  const curModel = modelName.trim().toLowerCase();
  if (chModels.length === 0) return modelName.trim();
  const exact = chModels.find((m) => m.trim().toLowerCase() === curModel);
  const sub = curModel
    ? chModels.find((m) => {
      const ml = m.trim().toLowerCase();
      return ml.includes(curModel) || curModel.includes(ml);
    })
    : null;
  return exact || sub || chModels[0];
}

export function inferCandidatePricing(model) {
  const lower = model.toLowerCase();
  if (lower.includes('image') || lower.includes('seedream') || lower.includes('dall-e') || lower.includes('flux')) {
    return { prompt: 0.10, completion: 0.10, cacheRead: 0.01 };
  }
  if (lower.includes('video') || lower.includes('seedance') || lower.includes('wan') || lower.includes('kling') || lower.includes('cogvideo') || lower.includes('sora')) {
    return { prompt: 0.50, completion: 0.50, cacheRead: 0.05 };
  }
  if (lower.includes('embed') || lower.includes('bge-') || lower.includes('rerank')) {
    return { prompt: 0.05, completion: 0.05, cacheRead: 0.005 };
  }
  return null;
}

export function buildRoutePayload(state, targetModel, modelRoute) {
  return {
    model: targetModel,
    // Pin the pricing group being edited so a route opened for a non-default
    // group does not overwrite the default group's prices.
    group_name: modelRoute?.group_name || 'default',
    fallback_model: state.fallbackModel === targetModel ? '' : state.fallbackModel,
    thinking_policy: state.thinkingPolicy,
    provider_updates: state.providers.map((p) => ({
      channel_id: p.channel_id,
      priority: p.priority || 1,
      weight: Number.isFinite(parseInt(p.weight, 10)) ? parseInt(p.weight, 10) : 50,
      mapped_model: (p.mapped_model || '').trim() || targetModel,
    })),
    prompt_price: parseFloat(state.promptPrice) || 0,
    completion_price: parseFloat(state.completionPrice) || 0,
    cache_read_price: parseFloat(state.cacheReadPrice) || 0,
    fixed_price: parseFloat(state.fixedPrice) || 0,
    currency: state.currency,
    off_peak_enabled: state.offPeakEnabled,
    off_peak_mode: state.offPeakEnabled ? (modelRoute?.off_peak_mode || 'custom') : 'none',
    off_peak_discount: modelRoute?.off_peak_discount ?? 0.5,
    off_peak_start: modelRoute?.off_peak_start || '00:00',
    off_peak_end: modelRoute?.off_peak_end || '08:30',
    off_peak_slots: modelRoute?.off_peak_slots || '',
  };
}
