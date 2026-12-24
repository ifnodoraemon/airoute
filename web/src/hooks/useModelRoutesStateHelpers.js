import { requestConfirm } from '../lib/confirmBus';

export function getModalityTabs(isZh) {
  return [
    { id: 'all', label: isZh ? '全部模态' : 'All' },
    { id: 'chat', label: isZh ? '对话' : 'Chat' },
    { id: 'images', label: isZh ? '生图' : 'Images' },
    { id: 'videos', label: isZh ? '视频' : 'Video' },
    { id: 'audio_speech', label: isZh ? '语音' : 'Audio' },
    { id: 'embeddings', label: isZh ? '向量' : 'Embedding' },
  ];
}

export function getModalityBadge(modality, isZh) {
  switch (modality) {
    case 'images':
      return { label: isZh ? '生图' : 'Image', color: 'text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800' };
    case 'audio_speech':
      return { label: isZh ? '语音TTS' : 'TTS', color: 'text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800' };
    case 'audio_transcription':
      return { label: isZh ? '语音STT' : 'STT', color: 'text-orange-700 bg-orange-50 dark:bg-orange-950/40 dark:text-orange-300 border-orange-200 dark:border-orange-800' };
    case 'videos':
      return { label: isZh ? '视频' : 'Video', color: 'text-purple-700 bg-purple-50 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200 dark:border-purple-800' };
    case 'embeddings':
      return { label: isZh ? '嵌入' : 'Embedding', color: 'text-cyan-700 bg-cyan-50 dark:bg-cyan-950/40 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800' };
    case 'rerank':
      return { label: isZh ? '重排' : 'Rerank', color: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' };
    default:
      return { label: isZh ? '对话/文本' : 'Chat', color: 'text-brand-active bg-brand-selected border-brand/20' };
  }
}

export function buildEditRoute(route, pricingRates) {
  // Price rows are keyed by (model, group); match exact group first, then default.
  const targetGroup = route.group_name || 'default';
  const price = pricingRates.find((p) => p.model === route.model && (p.group_name || 'default') === targetGroup)
    || pricingRates.find((p) => p.model === route.model && (p.group_name || 'default') === 'default');
  return {
    group_name: targetGroup,
    ...route,
    prompt_price: price ? price.prompt_price : 2.0,
    completion_price: price ? price.completion_price : 8.0,
    cache_read_price: price ? price.cache_read_price : 0.2,
    fixed_price: price ? price.fixed_price : 0.0,
    currency: price ? price.currency : 'CNY',
    off_peak_enabled: price ? (price.off_peak_enabled !== false) : true,
    off_peak_mode: price?.off_peak_mode || 'custom',
    off_peak_start: price?.off_peak_start || '00:00',
    off_peak_end: price?.off_peak_end || '08:30',
    off_peak_discount: price?.off_peak_discount ?? 0.5,
    off_peak_slots: price?.off_peak_slots || '',
    isNew: false,
  };
}

export function createEmptyRoute() {
  return {
    model: '',
    modality: 'chat',
    fallback_model: '',
    providers: [],
    prompt_price: 2.0,
    completion_price: 8.0,
    cache_read_price: 0.2,
    fixed_price: 0.0,
    currency: 'CNY',
    off_peak_enabled: true,
    off_peak_mode: 'custom',
    off_peak_start: '00:00',
    off_peak_end: '08:30',
    off_peak_discount: 0.5,
    off_peak_slots: '',
    isNew: true,
  };
}

export function computeSummary(modelRoutes, probeResults) {
  const spofRoutes = modelRoutes.filter((r) => (r.providers || []).length <= 1);
  return {
    spofRoutes,
    totalRoutes: modelRoutes.length,
    providerBindings: modelRoutes.reduce((sum, r) => sum + (r.providers || []).length, 0),
    boundChannelCount: new Set(modelRoutes.flatMap((r) => (r.providers || []).map((p) => p.channel_id))).size,
    modalityCount: new Set(modelRoutes.map((r) => r.modality || 'chat')).size,
    fallbackRouteCount: modelRoutes.filter((r) => r.fallback_model).length,
    probedModelCount: Object.keys(probeResults).filter((m) => (probeResults[m] || []).length > 0).length,
  };
}

export function filterModelRoutes(modelRoutes, selectedModality, searchQuery) {
  return modelRoutes.filter((r) => {
    if (selectedModality !== 'all' && r.modality !== selectedModality) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return r.model.toLowerCase().includes(q)
      || (r.providers || []).some((p) => p.channel_name.toLowerCase().includes(q));
  });
}

export async function loadModelRoutesBundle({
  isAdmin, adminFetch, showToast, isZh,
  setPermissionDenied, setLoading, setModelRoutes, setAllChannels,
  setQuotesAvailable, setSupplierQuotes, setPricingRates,
}) {
  // /admin/models/routes and /admin/channels are admin-only; fail fast for regular users.
  if (!isAdmin) {
    setPermissionDenied(true);
    setLoading(false);
    return;
  }
  setPermissionDenied(false);
  setLoading(true);
  try {
    const [routesRes, channelsRes, pricesRes, quotesRes] = await Promise.all([
      adminFetch('/api/v1/admin/models/routes'),
      adminFetch('/api/v1/admin/channels'),
      adminFetch('/api/v1/admin/pricing'),
      adminFetch('/api/v1/admin/supplier-costs').catch(() => null),
    ]);
    const data = await routesRes.json();
    if (routesRes.ok && data.code === 0) {
      setModelRoutes(data.data || []);
    } else {
      showToast(isZh ? '获取模型路由拓扑失败' : 'Failed to fetch model routes topology', 'warning');
    }
    if (channelsRes.ok) {
      const cData = await channelsRes.json();
      setAllChannels(cData.data || []);
    }
    setQuotesAvailable(false);
    if (quotesRes?.ok) {
      const quoteData = await quotesRes.json();
      if (quoteData.code === 0 && Array.isArray(quoteData.data)) {
        setSupplierQuotes(quoteData.data);
        setQuotesAvailable(true);
      }
    }
    if (pricesRes.ok) {
      const pData = await pricesRes.json();
      setPricingRates(pData.data || []);
    }
  } catch (err) {
    showToast((isZh ? '网络请求异常: ' : 'Network error: ') + err.message, 'warning');
  } finally {
    setLoading(false);
  }
}

export async function batchDeleteModelRoutes({
  selectedModels, adminFetch, showToast, isZh, setSelectedModels, fetchModelRoutes,
}) {
  if (selectedModels.length === 0) return;
  const confirmed = await requestConfirm({
    title: isZh ? '批量删除路由' : 'Delete routes',
    description: isZh
      ? `确定批量删除选中的 ${selectedModels.length} 个模型路由配置？渠道支持的模型配置将保留。`
      : `Delete selected ${selectedModels.length} model route configs? Channel capabilities will be retained.`,
  });
  if (!confirmed) return;
  try {
    const res = await adminFetch('/api/v1/admin/models/routes/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ models: selectedModels }),
    });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      showToast(data.warning || data.message || (isZh ? '已批量删除模型路由' : 'Selected model routes deleted'), data.warning ? 'warning' : 'success');
      setSelectedModels([]);
      fetchModelRoutes();
    } else {
      showToast(data.error || (isZh ? '批量删除失败' : 'Failed to delete routes'), 'warning');
    }
  } catch (err) {
    showToast((isZh ? '删除请求异常: ' : 'Delete error: ') + err.message, 'warning');
  }
}

export async function deleteSingleModelRoute({
  modelName, adminFetch, showToast, isZh, fetchModelRoutes,
}) {
  const confirmed = await requestConfirm({
    title: isZh ? '删除路由配置' : 'Delete route config',
    description: isZh
      ? `确定删除模型 [${modelName}] 路由配置？渠道支持的模型配置将保留。`
      : `Delete route config for [${modelName}]? Channel capabilities will be retained.`,
  });
  if (!confirmed) return;
  try {
    const query = new URLSearchParams({ model: modelName });
    const res = await adminFetch(`/api/v1/admin/models/routes?${query}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      const msg = isZh
        ? `已删除模型 [${modelName}] 路由，渠道模型配置已保留`
        : `Deleted route for [${modelName}]; channel capabilities retained`;
      showToast(data.warning || msg, data.warning ? 'warning' : 'success');
      fetchModelRoutes();
    } else {
      showToast(data.error || (isZh ? '删除失败' : 'Failed to delete route'), 'warning');
    }
  } catch (err) {
    showToast((isZh ? '删除请求异常: ' : 'Delete error: ') + err.message, 'warning');
  }
}

export async function probeSingleModelRoute({
  modelName, adminFetch, showToast, isZh, setProbingModel, setProbeResults,
}) {
  setProbingModel(modelName);
  try {
    const res = await adminFetch('/api/v1/admin/models/routes/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelName }),
    });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      setProbeResults((prev) => ({ ...prev, [modelName]: data.data || [] }));
      showToast(isZh ? `已完成 [${modelName}] 下游服务商实时连通性探测` : `Latency probe complete for [${modelName}] downstreams`, 'success');
    } else {
      showToast(data.error || (isZh ? '探测失败' : 'Probe failed'), 'warning');
    }
  } catch (err) {
    showToast((isZh ? '探测异常: ' : 'Probe error: ') + err.message, 'warning');
  } finally {
    setProbingModel(null);
  }
}
