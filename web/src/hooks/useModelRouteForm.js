import { useMemo, useState } from 'react';
import { routeThinkingAvailability, routeThinkingError } from '../lib/routeThinking';
import {
  DEFAULT_THINKING_POLICY,
  buildRoutePayload,
  getChannelModels,
  inferCandidatePricing,
  mapInitialProviders,
  pickDefaultChannelModel,
} from '../components/models/modelRouteFormHelpers';
import useModalA11y from './useModalA11y';
import useFormDirty from './useFormDirty';
import useUnsavedGuard from './useUnsavedGuard';

export { getChannelModels };

export default function useModelRouteForm({
  isOpen,
  onClose,
  modelRoute,
  allChannels,
  onSaveSuccess,
  adminFetch,
  showToast,
  isZh,
}) {
  const isNew = !modelRoute || modelRoute.isNew;
  const [modelName, setModelName] = useState(modelRoute?.model || '');
  const [fallbackModel, setFallbackModel] = useState(modelRoute?.fallback_model || '');
  const [thinkingPolicy, setThinkingPolicy] = useState(() => (
    modelRoute?.thinking_policy || { ...DEFAULT_THINKING_POLICY }
  ));
  const [promptPrice, setPromptPrice] = useState(modelRoute?.prompt_price ?? 2.0);
  const [completionPrice, setCompletionPrice] = useState(modelRoute?.completion_price ?? 8.0);
  const [cacheReadPrice, setCacheReadPrice] = useState(modelRoute?.cache_read_price ?? 0.2);
  // Per-request (fixed) price used by image / video / TTS routes; must be carried through on save.
  const [fixedPrice, setFixedPrice] = useState(modelRoute?.fixed_price ?? 0);
  const [currency] = useState(modelRoute?.currency || 'CNY');
  const [offPeakEnabled, setOffPeakEnabled] = useState(modelRoute?.off_peak_enabled !== false);
  const [providers, setProviders] = useState(() => mapInitialProviders(modelRoute));
  const [selectedChannelToAdd, setSelectedChannelToAdd] = useState('');
  const [selectedModelToAdd, setSelectedModelToAdd] = useState('');
  const [customAddMode, setCustomAddMode] = useState(false);
  const [customModeMap, setCustomModeMap] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const thinkingAvailability = routeThinkingAvailability(providers, allChannels, modelName);
  const thinkingError = routeThinkingError(thinkingPolicy, thinkingAvailability, isZh);

  const isDirty = useFormDirty(isOpen, {
    modelName,
    fallbackModel,
    promptPrice,
    completionPrice,
    cacheReadPrice,
    fixedPrice,
    currency,
    offPeakEnabled,
    providers,
    thinkingPolicy,
  });
  const { confirming, requestClose, keepEditing, discard } = useUnsavedGuard({ isOpen, isDirty, onClose });
  const dismiss = () => { if (!saving) requestClose(); };
  useModalA11y(isOpen, dismiss);

  const handleWeightChange = (channelId, val) => {
    const num = Math.max(1, parseInt(val, 10) || 1);
    setProviders((prev) => prev.map((p) => (p.channel_id === channelId ? { ...p, weight: num } : p)));
  };

  const handleMappedModelChange = (channelId, name) => {
    setProviders((prev) => prev.map((p) => (
      p.channel_id === channelId ? { ...p, mapped_model: name, thinking: undefined } : p
    )));
  };

  const handleRemoveProvider = (channelId) => {
    setProviders((prev) => prev.filter((p) => p.channel_id !== channelId));
  };

  const setProviderCustomMode = (channelId, enabled) => {
    setCustomModeMap((prev) => ({ ...prev, [channelId]: enabled }));
  };

  const handleSelectChannelToAdd = (channelIdStr) => {
    setSelectedChannelToAdd(channelIdStr);
    setCustomAddMode(false);
    if (!channelIdStr) {
      setSelectedModelToAdd('');
      return;
    }
    const targetChannel = allChannels.find((c) => c.id === parseInt(channelIdStr, 10));
    setSelectedModelToAdd(pickDefaultChannelModel(getChannelModels(targetChannel), modelName));
  };

  const handleAddChannel = () => {
    if (!selectedChannelToAdd) return;
    const chId = parseInt(selectedChannelToAdd, 10);
    const targetChannel = allChannels.find((c) => c.id === chId);
    if (!targetChannel) return;
    if (providers.some((p) => p.channel_id === chId)) {
      showToast(isZh ? '该服务商渠道已绑定在此模型中' : 'This channel provider is already bound to this model', 'warning');
      return;
    }
    const mapped = (selectedModelToAdd || '').trim() || modelName.trim() || targetChannel.name;
    setProviders((prev) => [
      ...prev,
      {
        channel_id: targetChannel.id,
        channel_name: targetChannel.name,
        channel_type: targetChannel.type,
        priority: 1,
        weight: 50,
        mapped_model: mapped,
      },
    ]);
    setSelectedChannelToAdd('');
    setSelectedModelToAdd('');
    setCustomAddMode(false);
  };

  const selectedAddChannel = allChannels.find((c) => c.id === parseInt(selectedChannelToAdd, 10));
  const addChannelModels = useMemo(() => getChannelModels(selectedAddChannel), [selectedAddChannel]);
  const availableChannelsToAdd = allChannels.filter(
    (ch) => !providers.some((p) => p.channel_id === ch.id),
  );

  const channelModelCandidates = useMemo(() => {
    const list = [];
    (allChannels || []).forEach((ch) => {
      getChannelModels(ch).forEach((m) => {
        if (!list.some((item) => item.model === m)) {
          list.push({ model: m, channel: ch });
        }
      });
    });
    return list;
  }, [allChannels]);

  const handleSelectCandidateModel = (item) => {
    setModelName(item.model);
    setProviders([{
      channel_id: item.channel.id,
      channel_name: item.channel.name,
      channel_type: item.channel.type,
      priority: 1,
      weight: 50,
      mapped_model: item.model,
    }]);
    const preset = inferCandidatePricing(item.model);
    if (preset) {
      setPromptPrice(preset.prompt);
      setCompletionPrice(preset.completion);
      setCacheReadPrice(preset.cacheRead);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    const targetModel = modelName.trim();
    if (!targetModel) {
      setError(isZh ? '请输入模型标识 (例如 deepseek-chat 或 gpt-4o)' : 'Please enter model ID (e.g., deepseek-chat or gpt-4o)');
      return;
    }
    if (thinkingError) {
      setError(thinkingError);
      return;
    }
    setSaving(true);
    try {
      const payload = buildRoutePayload(
        { fallbackModel, thinkingPolicy, providers, promptPrice, completionPrice, cacheReadPrice, fixedPrice, currency, offPeakEnabled },
        targetModel,
        modelRoute,
      );
      const res = await adminFetch('/api/v1/admin/models/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.code === 0) {
        const defaultMsg = isZh
          ? `模型 [${targetModel}] 路由配置已保存并完成热重载！`
          : `Model [${targetModel}] route configuration saved and reloaded!`;
        showToast(data.warning || defaultMsg, data.warning ? 'warning' : 'success');
        onSaveSuccess();
        onClose();
      } else {
        setError(data.error || (isZh ? '保存失败，请稍后重试' : 'Failed to save, please retry'));
      }
    } catch (err) {
      setError((isZh ? '网络异常: ' : 'Network error: ') + err.message);
    } finally {
      setSaving(false);
    }
  };

  return {
    isNew, modelName, setModelName, fallbackModel, setFallbackModel,
    thinkingPolicy, setThinkingPolicy, thinkingAvailability, thinkingError,
    promptPrice, setPromptPrice, completionPrice, setCompletionPrice,
    cacheReadPrice, setCacheReadPrice, fixedPrice, setFixedPrice,
    offPeakEnabled, setOffPeakEnabled, providers, customModeMap,
    selectedChannelToAdd, selectedModelToAdd, setSelectedModelToAdd,
    customAddMode, setCustomAddMode, addChannelModels, availableChannelsToAdd,
    channelModelCandidates, saving, error, confirming, keepEditing, discard, dismiss,
    handleWeightChange, handleMappedModelChange, handleRemoveProvider,
    setProviderCustomMode, handleSelectChannelToAdd, handleAddChannel,
    handleSelectCandidateModel, handleSave,
  };
}
