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

export function buildRawModels(modelRoutes, publicData) {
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

export function buildModalitiesList(rawModels, isZh) {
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

export function computeModelMetrics(modelName, channels, probeLatencies) {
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
}

export function hasTrippedService(channels, probeLatencies, publicData) {
  return channels.some((c) => (
    channelBreakerState(c) !== 'closed' || (probeLatencies[c.id] && probeLatencies[c.id].error)
  )) || Boolean(publicData && publicData.status === 'degraded');
}

export async function loadPublicServiceStatus({ setLoading, setPublicData, setLastUpdated }) {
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
}
