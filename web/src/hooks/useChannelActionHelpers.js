import { useCallback } from 'react';
import { apiFetch, apiJSON } from '../api/client';
import { apiMutation } from '../api/mutation';
import { requestConfirm } from '../lib/confirmBus';
import { buildPresetChannel, emptyChannel } from '../lib/providerPresets';

export function buildCreateChannelDraft() {
  return {
    name: '', type: 'gpustack', base_url: '', api_key: '', priority: 1, weight: 10,
    timeout_seconds: 60, max_concurrency: 0, queue_limit: 0, queue_wait_seconds: 0,
    models_str: '', mapping_rules: [],
    protocols: ['openai_chat', 'openai_response', 'embeddings', 'rerank', 'images'],
  };
}

export function buildEditChannelDraft(ch) {
  return {
    name: ch.name || '',
    type: ch.type || 'openai',
    base_url: ch.base_url || '',
    // The list endpoint no longer returns the upstream credential at all: the
    // response carries only `api_key_configured` and a display mask. Keep
    // `api_key` empty so an unchanged field cannot round-trip a secret; the
    // update handler preserves the stored key when the request omits it.
    api_key: '',
    api_key_configured: Boolean(ch.api_key_configured),
    // `??` rather than `||`: a stored 0 is a value, and turning it into 1/10
    // here would silently disagree with what the gateway persisted.
    priority: ch.priority ?? 1,
    weight: ch.weight ?? 10,
    timeout_seconds: ch.timeout_seconds ?? 60,
    max_concurrency: ch.max_concurrency ?? 0,
    queue_limit: ch.queue_limit ?? 0,
    queue_wait_seconds: ch.queue_wait_seconds ?? 0,
    model_capabilities: ch.model_capabilities || {},
    models_str: (ch.models || []).join(', '),
    mapping_rules: Object.entries(ch.model_mapping || {}).map(([from, to]) => ({ from, to })),
    protocols: ch.protocols || emptyChannel().protocols,
  };
}

export async function runBatchPing({ channels, isZh, setBatchTesting, setChannelLatencies, showToast }) {
  if (channels.length === 0) return;
  setBatchTesting(true);
  showToast(isZh ? '正在并发检测所有渠道连通性...' : 'Testing all channels in parallel...', 'info');
  const results = {};
  await Promise.all(channels.map(async (ch) => {
    try {
      const res = await apiFetch(`/api/v1/admin/channels/${ch.id}/test`, { method: 'POST' });
      const data = await res.json();
      results[ch.id] = {
        latency_ms: data.latency_ms || 0,
        success: data.code === 0,
        error: data.error || (data.code === 0 ? '' : (isZh ? '连接失败' : 'Connection failed')),
      };
    } catch (e) {
      results[ch.id] = { latency_ms: 0, success: false, error: e.message };
    }
  }));
  setChannelLatencies(results);
  setBatchTesting(false);
  const successCount = Object.values(results).filter((r) => r.success).length;
  showToast(
    isZh
      ? `体检完成: ${successCount}/${channels.length} 个渠道响应正常`
      : `Health check complete: ${successCount}/${channels.length} channels responsive`,
    successCount === channels.length ? 'success' : 'warning',
  );
}

export async function runTestChannel({ ch, isZh, setChannelLatencies, setTestingId, showToast }) {
  setTestingId(ch.id);
  try {
    const res = await apiFetch(`/api/v1/admin/channels/${ch.id}/test`, { method: 'POST' });
    const data = await res.json();
    if (data.code === 0) {
      setChannelLatencies((prev) => ({
        ...prev,
        [ch.id]: { latency_ms: data.latency_ms, success: true, error: '' },
      }));
      showToast(isZh ? `[${ch.name}] 连通测试成功！耗时: ${data.latency_ms} ms` : `[${ch.name}] Test successful! Latency: ${data.latency_ms} ms`, 'success');
    } else {
      setChannelLatencies((prev) => ({
        ...prev,
        [ch.id]: { latency_ms: 0, success: false, error: data.error || (isZh ? '连通失败' : 'Failed') },
      }));
      showToast(isZh ? `[${ch.name}] 测试失败: ${data.error || '无法连通'}` : `[${ch.name}] Test failed: ${data.error || 'Unreachable'}`, 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  } finally {
    setTestingId(null);
  }
}

export async function runDeleteChannel({ id, isZh, refresh, showToast }) {
  if (!(await requestConfirm({ title: isZh ? '注销模型提供商' : 'Remove provider', description: isZh ? '确认注销该模型提供商 (Provider)？' : 'Are you sure you want to remove this Provider?' }))) return;
  try {
    const result = await apiJSON(`/api/v1/admin/channels/${id}`, { method: 'DELETE' });
    showToast(result.warning || (isZh ? 'Provider 已注销，内存已更新' : 'Provider removed, memory updated'), result.warning ? 'warning' : 'info');
    refresh();
  } catch (err) {
    showToast((isZh ? '注销 Provider 失败: ' : 'Failed to remove provider: ') + err.message, 'error');
  }
}

export async function runBatchDeleteChannels({ isZh, refresh, selectedChannelIds, setSelectedChannelIds, showToast }) {
  if (selectedChannelIds.length === 0) return;
  if (!(await requestConfirm({ title: isZh ? '批量删除渠道' : 'Delete channels', description: isZh ? `确认批量删除选中的 ${selectedChannelIds.length} 个服务商渠道？` : `Confirm delete selected ${selectedChannelIds.length} channels?` }))) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/channels/batch-delete', 'POST', { ids: selectedChannelIds }, apiFetch);
    if (requestSucceeded) {
      showToast(data.warning || data.message || (isZh ? '已批量删除服务商渠道' : 'Selected channels deleted'), data.warning ? 'warning' : 'success');
      setSelectedChannelIds([]);
      refresh();
    } else {
      showToast(data.error || (isZh ? '批量删除失败' : 'Failed to delete channels'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

// `overrideIds` lets a single row act on itself (ChannelsView passes [ch.id]);
// without it the batch handler only looked at the checkbox selection, so a
// single-row toggle either did nothing or changed a different, unrelated set of
// channels.
export async function runBatchStatusChannels({ isZh, overrideIds, refresh, selectedChannelIds, setSelectedChannelIds, showToast, status }) {
  const targetIds = Array.isArray(overrideIds) && overrideIds.length > 0
    ? overrideIds
    : selectedChannelIds;
  if (targetIds.length === 0) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/channels/batch-status', 'POST', { ids: targetIds, status }, apiFetch);
    if (requestSucceeded) {
      showToast(data.warning || data.message || (isZh ? '批量更新状态成功' : 'Batch update status successful'), data.warning ? 'warning' : 'success');
      // Only the checkbox-driven flow owns the selection.
      if (!Array.isArray(overrideIds)) setSelectedChannelIds([]);
      refresh();
    } else {
      showToast(data.error || (isZh ? '更新失败' : 'Update failed'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

export function useChannelOperations({
  channels, isZh, refresh, selectedChannelIds, setBatchTesting, setChannelLatencies,
  setSelectedChannelIds, setTestingId, showToast,
}) {
  const handleBatchPing = useCallback(
    () => runBatchPing({ channels, isZh, setBatchTesting, setChannelLatencies, showToast }),
    [channels, isZh, setBatchTesting, setChannelLatencies, showToast],
  );
  const handleDeleteChannel = useCallback(
    (id) => runDeleteChannel({ id, isZh, refresh, showToast }),
    [isZh, showToast, refresh],
  );
  const handleTestChannel = useCallback(
    (ch) => runTestChannel({ ch, isZh, setChannelLatencies, setTestingId, showToast }),
    [isZh, setChannelLatencies, setTestingId, showToast],
  );
  const handleBatchDeleteChannels = useCallback(
    () => runBatchDeleteChannels({ isZh, refresh, selectedChannelIds, setSelectedChannelIds, showToast }),
    [selectedChannelIds, isZh, showToast, setSelectedChannelIds, refresh],
  );
  const handleBatchStatusChannels = useCallback(
    (status, overrideIds) => runBatchStatusChannels({ isZh, overrideIds, refresh, selectedChannelIds, setSelectedChannelIds, showToast, status }),
    [selectedChannelIds, showToast, isZh, setSelectedChannelIds, refresh],
  );

  return {
    handleBatchPing,
    handleBatchTest: handleBatchPing,
    handleDeleteChannel,
    handleTestChannel,
    handleBatchDeleteChannels,
    handleBatchStatusChannels,
  };
}

export function useChannelDraftActions({
  isZh, setEditingChannelId, setNewChannel, setProbeAlert, setShowChannelModal, showToast,
}) {
  const applyPreset = useCallback((presetKey) => {
    setNewChannel((prev) => {
      const built = buildPresetChannel(presetKey, prev);
      if (built) {
        showToast(isZh ? built.messageZh : built.messageEn, 'info');
        return built.channel;
      }
      return prev;
    });
  }, [isZh, showToast, setNewChannel]);

  const toggleProtocol = useCallback((proto) => {
    setNewChannel((prev) => {
      const exists = prev.protocols.includes(proto);
      return exists
        ? { ...prev, protocols: prev.protocols.filter((p) => p !== proto) }
        : { ...prev, protocols: [...prev.protocols, proto] };
    });
  }, [setNewChannel]);

  const openCreateChannel = useCallback(() => {
    setEditingChannelId(null);
    setNewChannel(buildCreateChannelDraft());
    setProbeAlert(null);
    setShowChannelModal(true);
  }, [setEditingChannelId, setNewChannel, setProbeAlert, setShowChannelModal]);

  const handleEditChannel = useCallback((ch) => {
    setEditingChannelId(ch.id);
    setNewChannel(buildEditChannelDraft(ch));
    setProbeAlert(null);
    setShowChannelModal(true);
  }, [setEditingChannelId, setNewChannel, setProbeAlert, setShowChannelModal]);

  return { applyPreset, toggleProtocol, openCreateChannel, handleEditChannel };
}
