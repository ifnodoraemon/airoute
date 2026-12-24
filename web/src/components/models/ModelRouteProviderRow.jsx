import { AlertTriangle, Edit3, Trash2 } from 'lucide-react';
import { getChannelModels } from './modelRouteFormHelpers';

function CustomMappedModelInput({ provider, channelModels, isZh, onMappedModelChange, onSetCustomMode }) {
  return (
    <div className="flex-1 flex items-center space-x-1.5">
      <input
        type="text"
        value={provider.mapped_model}
        onChange={(e) => onMappedModelChange(provider.channel_id, e.target.value)}
        placeholder={isZh ? '远端模型标识 (可选)' : 'Remote model ID (optional)'}
        className="flex-1 bg-subtle border border-light rounded-lg px-2.5 py-1 text-[11px] font-mono text-primary placeholder:text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
      />
      {channelModels.length > 0 && (
        <button
          type="button"
          onClick={() => onSetCustomMode(provider.channel_id, false)}
          className="text-[11px] text-brand-active hover:opacity-85 px-2 py-1 bg-brand-selected rounded-lg transition cursor-pointer shrink-0 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          title={isZh ? '切换为服务商模型下拉列表' : 'Switch to model dropdown'}
        >
          {isZh ? '从渠道选择' : 'From Channel'}
        </button>
      )}
    </div>
  );
}

function ChannelMappedModelSelect({ provider, channelModels, modelName, isZh, onMappedModelChange, onSetCustomMode }) {
  const trimmedRoute = modelName.trim();

  return (
    <div className="flex-1 flex items-center space-x-1.5">
      <select
        value={provider.mapped_model}
        onChange={(e) => {
          if (e.target.value === '__custom__') {
            onSetCustomMode(provider.channel_id, true);
          } else {
            onMappedModelChange(provider.channel_id, e.target.value);
          }
        }}
        className="flex-1 bg-subtle border border-light rounded-lg px-2.5 py-1 text-[11px] font-mono text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand truncate cursor-pointer"
      >
        {provider.mapped_model && !channelModels.includes(provider.mapped_model) && (
          <option value={provider.mapped_model}>
            {isZh ? `当前: ${provider.mapped_model}` : `Current: ${provider.mapped_model}`}
          </option>
        )}
        {trimmedRoute && !channelModels.includes(trimmedRoute) && provider.mapped_model !== trimmedRoute && (
          <option value={trimmedRoute}>
            {isZh ? `与路由同名 (${trimmedRoute})` : `Same as route (${trimmedRoute})`}
          </option>
        )}
        {channelModels.map((m) => (
          <option key={m} value={m}>
            {m} {m === trimmedRoute ? (isZh ? '(与路由同名)' : '(Same as route)') : ''}
          </option>
        ))}
        <option value="__custom__">{isZh ? '自定义手填模型名...' : 'Custom model ID...'}</option>
      </select>
      <button
        type="button"
        onClick={() => onSetCustomMode(provider.channel_id, true)}
        className="p-1 text-secondary hover:text-brand-active hover:bg-brand-selected rounded-lg transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isZh ? '手动输入自定义模型标识' : 'Enter custom model ID'}
      >
        <Edit3 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function ProviderMappedModelControl(props) {
  if (props.isCustomMode || props.channelModels.length === 0) {
    return <CustomMappedModelInput {...props} />;
  }
  return <ChannelMappedModelSelect {...props} />;
}

function ProviderWarnings({ channel, channelModels, mappedModel, isZh }) {
  if (!channel) return null;
  const isInactive = channel.status === 'inactive' || channel.status === 'disabled';
  const isUndeclared = channelModels.length > 0 && !channelModels.includes('*')
    && mappedModel && !channelModels.includes(mappedModel);

  return (
    <>
      {isInactive && (
        <div className="mt-1 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-sm px-2 py-0.5 flex items-center space-x-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{isZh ? '该服务商渠道当前处于停用状态' : 'This upstream provider is currently inactive'}</span>
        </div>
      )}
      {isUndeclared && (
        <div className="mt-1 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-sm px-2 py-0.5 flex items-center space-x-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isZh
              ? `渠道模型库中未声明「${mappedModel}」，请确认远端真实支持`
              : `Model "${mappedModel}" is not in channel catalog; verify remote availability`}
          </span>
        </div>
      )}
    </>
  );
}

function ProviderRowControls({ provider, isZh, onWeightChange, onRemoveProvider }) {
  return (
    <div className="flex items-center space-x-3 shrink-0 self-end sm:self-center">
      <div className="flex items-center space-x-1.5">
        <span
          className="ui-meta"
          title={isZh
            ? '权重与优先级仅作用于当前模型路由，不修改渠道默认配置或其他模型路由。'
            : 'Weight and priority apply only to this model route; channel defaults and other routes are retained.'}
        >
          {isZh ? '权重:' : 'Weight:'}
        </span>
        <input
          type="number"
          min="1"
          max="1000"
          value={provider.weight}
          onChange={(e) => onWeightChange(provider.channel_id, e.target.value)}
          className="w-14 bg-subtle border border-light rounded-lg px-1.5 py-1 text-center font-mono tabular-nums text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
        />
      </div>

      <button
        type="button"
        onClick={() => onRemoveProvider(provider.channel_id)}
        className="p-1.5 text-secondary hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isZh ? '移除服务商' : 'Remove provider'}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export default function ModelRouteProviderRow({
  provider,
  channel,
  isCustomMode,
  modelName,
  isZh,
  onWeightChange,
  onMappedModelChange,
  onRemoveProvider,
  onSetCustomMode,
}) {
  const channelModels = getChannelModels(channel);

  return (
    <div className="p-3 bg-surface hover:bg-subtle/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-primary truncate">{provider.channel_name}</span>
          <span className="text-xs font-mono px-1.5 py-0.5 rounded-sm bg-subtle text-secondary">
            {provider.channel_type}
          </span>
          {channelModels.length > 0 && (
            <span className="ui-meta tabular-nums">
              {isZh ? `(${channelModels.length} 个可用模型)` : `(${channelModels.length} models available)`}
            </span>
          )}
        </div>

        <div className="flex items-center space-x-1.5">
          <span className="ui-meta shrink-0">{isZh ? '上游模型:' : 'Mapped Model:'}</span>
          <ProviderMappedModelControl
            provider={provider}
            channelModels={channelModels}
            isCustomMode={isCustomMode}
            modelName={modelName}
            isZh={isZh}
            onMappedModelChange={onMappedModelChange}
            onSetCustomMode={onSetCustomMode}
          />
        </div>

        <ProviderWarnings
          channel={channel}
          channelModels={channelModels}
          mappedModel={provider.mapped_model}
          isZh={isZh}
        />
      </div>

      <ProviderRowControls
        provider={provider}
        isZh={isZh}
        onWeightChange={onWeightChange}
        onRemoveProvider={onRemoveProvider}
      />
    </div>
  );
}
