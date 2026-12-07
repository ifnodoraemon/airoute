import { Layers, Plus } from 'lucide-react';
import ModelRouteProviderRow from './ModelRouteProviderRow';

function QuickAddProviderRow({
  availableChannelsToAdd,
  selectedChannelToAdd,
  selectedModelToAdd,
  customAddMode,
  addChannelModels,
  modelName,
  isZh,
  onSelectChannelToAdd,
  onModelToAddChange,
  onSetCustomAddMode,
  onAddChannel,
}) {
  const trimmedRoute = modelName.trim();

  return (
    <div className="pt-2 border-t border-light space-y-1.5">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <select
          value={selectedChannelToAdd}
          onChange={(e) => onSelectChannelToAdd(e.target.value)}
          className="flex-1 bg-subtle border border-light rounded-xl px-3 py-1.5 text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand cursor-pointer"
        >
          <option value="">{isZh ? '-- 选择上游服务商 --' : '-- Select Upstream Provider --'}</option>
          {availableChannelsToAdd.map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.name} ({ch.type})
            </option>
          ))}
        </select>

        {selectedChannelToAdd && (
          <div className="flex-1 flex items-center space-x-1.5">
            {customAddMode || addChannelModels.length === 0 ? (
              <input
                type="text"
                value={selectedModelToAdd}
                onChange={(e) => onModelToAddChange(e.target.value)}
                placeholder={isZh ? '上游模型标识' : 'Upstream model ID'}
                className="flex-1 bg-subtle border border-light rounded-xl px-2.5 py-1.5 font-mono text-xs text-primary placeholder:text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
              />
            ) : (
              <select
                value={selectedModelToAdd}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    onSetCustomAddMode(true);
                    onModelToAddChange(trimmedRoute);
                  } else {
                    onModelToAddChange(e.target.value);
                  }
                }}
                className="flex-1 bg-subtle border border-light rounded-xl px-2.5 py-1.5 font-mono text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand truncate cursor-pointer"
              >
                {trimmedRoute && !addChannelModels.includes(trimmedRoute) && (
                  <option value={trimmedRoute}>
                    {isZh ? `与路由同名 (${trimmedRoute})` : `Same as route (${trimmedRoute})`}
                  </option>
                )}
                {addChannelModels.map((m) => (
                  <option key={m} value={m}>
                    {m} {m === trimmedRoute ? (isZh ? '(同名)' : '(Same)') : ''}
                  </option>
                ))}
                <option value="__custom__">{isZh ? '自定义输入...' : 'Custom input...'}</option>
              </select>
            )}

            {addChannelModels.length > 0 && customAddMode && (
              <button
                type="button"
                onClick={() => {
                  onSetCustomAddMode(false);
                  onModelToAddChange(addChannelModels[0] || trimmedRoute);
                }}
                className="px-2 py-1 bg-brand-selected hover:opacity-85 text-brand-active rounded-lg text-[11px] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
              >
                {isZh ? '列表' : 'List'}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onAddChannel}
          disabled={!selectedChannelToAdd}
          className="px-3.5 py-1.5 bg-brand hover:bg-brand-hover disabled:bg-subtle disabled:text-secondary/60 text-white rounded-lg font-medium shadow-sm flex items-center justify-center space-x-1 transition shrink-0 cursor-pointer disabled:cursor-not-allowed text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isZh ? '添加' : 'Add'}</span>
        </button>
      </div>
    </div>
  );
}

export default function ModelRouteProvidersSection({
  providers,
  allChannels,
  customModeMap,
  modelName,
  availableChannelsToAdd,
  selectedChannelToAdd,
  selectedModelToAdd,
  customAddMode,
  addChannelModels,
  isZh,
  onWeightChange,
  onMappedModelChange,
  onRemoveProvider,
  onSetCustomMode,
  onSelectChannelToAdd,
  onModelToAddChange,
  onSetCustomAddMode,
  onAddChannel,
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="font-semibold text-primary flex items-center space-x-1.5">
          <Layers className="w-3.5 h-3.5 text-brand-active" />
          <span className="tabular-nums">
            {isZh ? '上游服务商' : 'Upstream Providers'} ({providers.length})
          </span>
        </label>
      </div>

      {providers.length === 0 ? (
        <div className="p-3 rounded-xl bg-subtle/60 border border-dashed border-light text-center text-secondary text-xs">
          {isZh ? '未绑定服务商' : 'No upstream providers bound'}
        </div>
      ) : (
        <div className="border border-light rounded-xl overflow-hidden divide-y divide-light">
          {providers.map((provider) => (
            <ModelRouteProviderRow
              key={provider.channel_id}
              provider={provider}
              channel={allChannels.find((c) => c.id === provider.channel_id)}
              isCustomMode={!!customModeMap[provider.channel_id]}
              modelName={modelName}
              isZh={isZh}
              onWeightChange={onWeightChange}
              onMappedModelChange={onMappedModelChange}
              onRemoveProvider={onRemoveProvider}
              onSetCustomMode={onSetCustomMode}
            />
          ))}
        </div>
      )}

      {availableChannelsToAdd.length > 0 && (
        <QuickAddProviderRow
          availableChannelsToAdd={availableChannelsToAdd}
          selectedChannelToAdd={selectedChannelToAdd}
          selectedModelToAdd={selectedModelToAdd}
          customAddMode={customAddMode}
          addChannelModels={addChannelModels}
          modelName={modelName}
          isZh={isZh}
          onSelectChannelToAdd={onSelectChannelToAdd}
          onModelToAddChange={onModelToAddChange}
          onSetCustomAddMode={onSetCustomAddMode}
          onAddChannel={onAddChannel}
        />
      )}
    </div>
  );
}
