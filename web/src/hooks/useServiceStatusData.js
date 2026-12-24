import { useState, useEffect, useCallback, useRef } from 'react';
import { copyToClipboard as crossOriginCopy } from '../config';

// Public status polling cadence.
const AUTO_REFRESH_MS = 30000;

/**
 * Normalise a channel's circuit-breaker state.
 *
 * The gateway serialises two independent fields (controlplane/channel_view.go):
 *   status          -> 'active' | 'disabled'   (operator enablement)
 *   breaker_status  -> 'CLOSED' | 'OPEN' | 'HALF-OPEN' (routing health)
 * Only the second one says whether traffic is being routed around the channel.
 *
 * @param {{breaker_status?: string}} channel
 * @returns {'open'|'half_open'|'closed'} 'closed' when no breaker has tripped.
 */
export function channelBreakerState(channel) {
  const breaker = String(channel?.breaker_status || '').toUpperCase();
  if (breaker === 'OPEN' || breaker === 'TRIPPED') return 'open';
  if (breaker === 'HALF-OPEN' || breaker === 'HALF_OPEN') return 'half_open';
  return 'closed';
}

function getModalityFromModel(modelName, existingModality) {
  if (existingModality && existingModality !== 'chat') return existingModality;
  const lower = modelName.toLowerCase();
  if (lower.includes('rerank') || lower.includes('bge-reranker')) return 'rerank';
  if (lower.includes('embed') || lower.includes('bge-large') || lower.includes('bge-m3')) {
    return 'embeddings';
  }
  if (
    lower.includes('sora') ||
    lower.includes('video') ||
    lower.includes('seedance') ||
    lower.includes('gen-3') ||
    lower.includes('kling') ||
    lower.includes('cogvideo') ||
    lower.includes('视频')
  ) {
    return 'videos';
  }
  if (
    lower.includes('tts') ||
    lower.includes('whisper') ||
    lower.includes('audio') ||
    lower.includes('speech') ||
    lower.includes('voice') ||
    lower.includes('语音')
  ) {
    return 'audio';
  }
  if (
    lower.includes('image') ||
    lower.includes('dall-e') ||
    lower.includes('flux') ||
    lower.includes('midjourney') ||
    lower.includes('sdxl') ||
    lower.includes('图像')
  ) {
    return 'images';
  }
  if (
    lower.includes('vision') ||
    lower.includes('omni') ||
    lower.includes('vl') ||
    lower.includes('4o')
  ) {
    return 'vision';
  }
  return 'chat';
}

function buildRawModels(modelRoutes, publicData) {
  if (modelRoutes.length > 0) {
    return modelRoutes.map((mr) => {
      const providers = Array.isArray(mr.providers) ? mr.providers : [];
      const activeCount = providers.filter((p) => p.status === 'active').length;
      return {
        model: mr.model,
        modality: getModalityFromModel(mr.model, mr.modality),
        status: activeCount > 0 ? 'operational' : 'degraded',
        fallback_model: mr.fallback_model,
        activeProviders: activeCount,
        totalProviders: providers.length,
        providers,
      };
    });
  }
  if (publicData?.models && publicData.models.length > 0) {
    return publicData.models.map((m) => ({
      ...m,
      modality: getModalityFromModel(m.model, m.modality),
      providers: [],
    }));
  }
  return [];
}

function buildModalitiesList(rawModels, isZh) {
  const counts = rawModels.reduce((acc, m) => {
    acc[m.modality] = (acc[m.modality] || 0) + 1;
    return acc;
  }, {});

  return [
    { id: 'all', label: isZh ? '全部模态' : 'All Modalities', count: rawModels.length },
    { id: 'chat', label: isZh ? '文本对话' : 'Chat & Text', count: counts.chat || 0 },
    { id: 'vision', label: isZh ? '多模态视觉' : 'Vision', count: counts.vision || 0 },
    { id: 'images', label: isZh ? '图像生成' : 'Images', count: counts.images || 0 },
    { id: 'audio', label: isZh ? '语音音频' : 'Audio', count: counts.audio || 0 },
    { id: 'videos', label: isZh ? '视频生成' : 'Video', count: counts.videos || 0 },
    { id: 'embeddings', label: isZh ? '向量嵌入' : 'Embeddings', count: counts.embeddings || 0 },
  ].filter((item) => item.id === 'all' || item.count > 0);
}

export default function useServiceStatusData({
  isLoggedIn,
  onRefresh,
  modelRoutes,
  channels,
  probeLatencies,
  showToast,
  isZh,
}) {
  const [publicData, setPublicData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(30);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModality, setSelectedModality] = useState('all');
  const [copiedModel, setCopiedModel] = useState('');

  const fetchPublicStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/public/status');
      if (res.ok) {
        const json = await res.json();
        if (json.code === 0 && json.data) {
          setPublicData(json.data);
          setLastUpdated(new Date());
        }
      }
    } catch (e) {
      console.warn('Failed to fetch public status:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  // This page is public: an anonymous visitor must only ever reach public
  // endpoints. Console data (`onRefresh`) is refreshed only when signed in.
  const onRefreshRef = useRef(onRefresh);
  const isLoggedInRef = useRef(isLoggedIn);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
    isLoggedInRef.current = isLoggedIn;
  }, [onRefresh, isLoggedIn]);

  const nextAutoRefreshAtRef = useRef(Date.now() + AUTO_REFRESH_MS);

  const refreshAll = useCallback(() => {
    fetchPublicStatus();
    if (isLoggedInRef.current) onRefreshRef.current?.();
  }, [fetchPublicStatus]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // 30-second auto-refresh. Requests run in the timer callback, never inside a
  // state updater (an updater may be replayed, which duplicated requests).
  useEffect(() => {
    if (!autoRefresh) return undefined;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((nextAutoRefreshAtRef.current - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining > 0) return;
      nextAutoRefreshAtRef.current = Date.now() + AUTO_REFRESH_MS;
      refreshAll();
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, refreshAll]);

  const handleManualRefresh = () => {
    nextAutoRefreshAtRef.current = Date.now() + AUTO_REFRESH_MS;
    setCountdown(Math.ceil(AUTO_REFRESH_MS / 1000));
    refreshAll();
    showToast?.(isZh ? '服务状态已实时刷新' : 'Service status refreshed', 'info');
  };

  const copyModelId = async (text) => {
    await crossOriginCopy(text);
    setCopiedModel(text);
    showToast?.(isZh ? `已复制模型名称: ${text}` : `Copied model ID: ${text}`, 'success');
    setTimeout(() => setCopiedModel(''), 2000);
  };

  const rawModels = buildRawModels(modelRoutes, publicData);
  const displayModels = rawModels.filter((m) => {
    const matchesSearch =
      !searchQuery.trim() || m.model.toLowerCase().includes(searchQuery.toLowerCase().trim());
    const matchesModality = selectedModality === 'all' || m.modality === selectedModality;
    return matchesSearch && matchesModality;
  });

  const anyTripped =
    channels.some(
      (c) =>
        channelBreakerState(c) !== 'closed' ||
        (probeLatencies[c.id] && probeLatencies[c.id].error)
    ) || Boolean(publicData && publicData.status === 'degraded');

  // Show only actual probe measurements; no synthetic SLA or latency values.
  const getModelMetrics = (modelName) => {
    let realProbeMs = null;
    if (channels && channels.length > 0 && probeLatencies) {
      for (const ch of channels) {
        if (ch.models && (ch.models.includes(modelName) || ch.models.includes('*'))) {
          const lat = probeLatencies[ch.id];
          if (lat && !lat.error && lat.latency_ms > 0) {
            if (realProbeMs === null || lat.latency_ms < realProbeMs) {
              realProbeMs = lat.latency_ms;
            }
          }
        }
      }
    }
    return { realProbeMs };
  };

  return {
    loading,
    lastUpdated,
    autoRefresh,
    setAutoRefresh,
    countdown,
    searchQuery,
    setSearchQuery,
    selectedModality,
    setSelectedModality,
    copiedModel,
    rawModels,
    displayModels,
    modalitiesList: buildModalitiesList(rawModels, isZh),
    anyTripped,
    getModelMetrics,
    handleManualRefresh,
    copyModelId,
  };
}
