import { Copy, Edit3, Play, RefreshCw, Trash2 } from 'lucide-react';

function formatProtocolLabel(p, isZh) {
  if (p === 'openai_chat' || p === 'chat') return isZh ? '对话' : 'Chat';
  if (p === 'openai_response' || p === 'responses' || p === 'response') return 'Response';
  if (p === 'anthropic_messages' || p === 'messages') return 'Messages';
  if (p === 'images' || p === 'image_generation') return isZh ? '生图' : 'Images';
  if (p === 'audio_speech' || p === 'tts') return 'TTS';
  if (p === 'audio_transcription' || p === 'stt') return 'STT';
  if (p === 'videos' || p === 'video_generation') return isZh ? '视频' : 'Videos';
  if (p === 'embeddings' || p === 'embedding') return isZh ? '向量' : 'Embeddings';
  if (p === 'rerank' || p === 'reranker') return isZh ? '重排' : 'Rerank';
  return p;
}

function ChannelProtocolsCell({ protocols, isZh }) {
  return (
    <td className="ui-td hidden xl:table-cell">
      <div className="flex flex-wrap gap-1 max-w-xs">
        {!protocols || protocols.length === 0 ? (
          <span className="text-xs text-secondary font-mono">{isZh ? '全功能' : 'All'}</span>
        ) : (
          protocols.slice(0, 3).map((p) => (
            <span key={p} className="px-1.5 py-0.5 rounded text-xs font-mono text-secondary bg-subtle border border-light/60">
              {formatProtocolLabel(p, isZh)}
            </span>
          ))
        )}
        {protocols && protocols.length > 3 && (
          <span className="text-xs font-mono text-secondary">+{protocols.length - 3}</span>
        )}
      </div>
    </td>
  );
}

function ChannelModelsCell({ models }) {
  return (
    <td className="ui-td hidden md:table-cell">
      <div className="flex flex-wrap gap-1 max-w-xs">
        {!models || models.length === 0 ? (
          <span className="text-xs text-secondary">-</span>
        ) : (
          models.slice(0, 2).map((m) => (
            <span key={m} className="px-1.5 py-0.5 rounded text-xs font-mono text-secondary bg-subtle border border-light/60">
              {m}
            </span>
          ))
        )}
        {models && models.length > 2 && (
          <span className="px-1.5 py-0.5 rounded text-xs font-mono text-secondary" title={models.slice(2).join(', ')}>
            +{models.length - 2}
          </span>
        )}
      </div>
    </td>
  );
}

function ChannelLatencyCell({ probe, isZh }) {
  return (
    <td className="ui-td font-mono text-xs tabular-nums">
      {probe ? (
        probe.success ? (
          <span className="text-emerald-600 dark:text-emerald-400">{probe.latency_ms} ms</span>
        ) : (
          <span className="text-rose-600 dark:text-rose-400" title={probe.error || (isZh ? '探测失败' : 'Probe failed')}>
            {isZh ? '失败' : 'Failed'}
          </span>
        )
      ) : (
        <span className="text-secondary">—</span>
      )}
    </td>
  );
}

function ChannelRowActions({ ch, handleDeleteChannel, handleEditChannel, handleTestChannel, isZh, testingId }) {
  return (
    <td className="ui-td text-right">
      <div className="flex items-center justify-end gap-1.5">
        <button
          onClick={() => handleTestChannel(ch)}
          disabled={testingId === ch.id}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '连通性测试' : 'Ping test'}
          aria-label={isZh ? '连通性测试' : 'Ping test'}
        >
          {testingId === ch.id ? <RefreshCw className="w-3 h-3 animate-spin text-secondary" /> : <Play className="w-3 h-3 text-secondary" />}
          <span className="hidden sm:inline">Ping</span>
        </button>
        <button
          onClick={() => handleEditChannel(ch)}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '编辑' : 'Edit'}
          aria-label={isZh ? '编辑' : 'Edit'}
        >
          <Edit3 className="w-3 h-3 text-secondary sm:hidden" />
          <span className="hidden sm:inline">{isZh ? '编辑' : 'Edit'}</span>
        </button>
        <button
          onClick={() => handleDeleteChannel(ch.id)}
          className="text-xs px-2 py-1 text-secondary hover:text-rose-600 dark:hover:text-rose-400 transition font-medium cursor-pointer"
          title={isZh ? '删除' : 'Delete'}
          aria-label={isZh ? '删除' : 'Delete'}
        >
          <Trash2 className="w-3.5 h-3.5 sm:hidden" />
          <span className="hidden sm:inline">{isZh ? '删除' : 'Delete'}</span>
        </button>
      </div>
    </td>
  );
}

function buildHealthDetail(ch, probe, isZh) {
  return [
    `${isZh ? '熔断器' : 'Breaker'}: ${ch.breaker_status || (isZh ? '未知' : 'unknown')}`,
    probe
      ? `${isZh ? '探测' : 'Probe'}: ${probe.success ? `${probe.latency_ms} ms` : (probe.error || (isZh ? '失败' : 'failed'))}`
      : (isZh ? '本次会话未探测' : 'not probed in this session'),
  ].join(' · ');
}

function ChannelPrimaryCells({ ch, copyToClipboard, isVisible, isZh, onNavigateToProcurement }) {
  return (
    <>
      {isVisible('name') && (
        <td className="ui-td min-w-[120px] font-medium text-primary">
          <span className="block max-w-[200px] truncate text-xs font-medium text-primary" title={ch.name}>{ch.name}</span>
          {onNavigateToProcurement && <button type="button" className="mt-1 text-[11px] text-brand-active hover:underline cursor-pointer" onClick={() => onNavigateToProcurement(ch.name)}>{isZh ? '模型采购报价' : 'Model purchase quotes'}</button>}
        </td>
      )}
      {isVisible('type') && (
        <td className="ui-td hidden sm:table-cell">
          <span className="px-2 py-0.5 rounded text-xs font-mono text-secondary bg-subtle border border-light/60">{ch.type}</span>
        </td>
      )}
      {isVisible('base_url') && (
        <td className="ui-td hidden lg:table-cell max-w-xs font-mono text-xs text-secondary">
          <div className="flex items-center space-x-1.5">
            <span className="truncate max-w-[220px]">{ch.base_url}</span>
            <button onClick={() => copyToClipboard(ch.base_url)} className="text-secondary hover:text-brand-active transition p-0.5 cursor-pointer" title={isZh ? '复制 Base URL' : 'Copy Base URL'}>
              <Copy className="w-3 h-3" />
            </button>
          </div>
        </td>
      )}
    </>
  );
}

export function ChannelTableRow({
  ch, HEALTH_META, channelLatencies, copyToClipboard, getChannelHealth, handleDeleteChannel,
  handleEditChannel, handleTestChannel, isVisible, isZh, onNavigateToProcurement,
  selectedChannelIds, setSelectedChannelIds, testingId, toggleSingleStatus,
}) {
  const probe = channelLatencies[ch.id];
  const healthMeta = HEALTH_META[getChannelHealth(ch, channelLatencies)];
  const toggleRow = (e) => {
    e.stopPropagation();
    setSelectedChannelIds((prev) => (e.target.checked ? [...prev, ch.id] : prev.filter((x) => x !== ch.id)));
  };
  return (
    <tr className="ui-tr-hover">
      <td className="ui-td w-10 px-2 text-center sm:px-4">
        <input type="checkbox" className="rounded border-light text-brand-active focus:ring-brand/30 cursor-pointer" checked={selectedChannelIds.includes(ch.id)} onChange={toggleRow} />
      </td>
      <ChannelPrimaryCells {...{ ch, copyToClipboard, isVisible, isZh, onNavigateToProcurement }} />
      {isVisible('protocols') && <ChannelProtocolsCell protocols={ch.protocols} isZh={isZh} />}
      {isVisible('models') && <ChannelModelsCell models={ch.models} />}
      {isVisible('priority') && <td className="ui-td hidden sm:table-cell font-mono text-xs tabular-nums text-secondary">{ch.priority}</td>}
      {isVisible('weight') && <td className="ui-td hidden sm:table-cell font-mono text-xs tabular-nums text-secondary">{ch.weight}</td>}
      {isVisible('enabled') && (
        <td className="ui-td">
          <button onClick={() => toggleSingleStatus(ch)} className="inline-flex items-center space-x-1.5 text-xs text-secondary hover:text-primary transition cursor-pointer" title={isZh ? '点击切换启用状态' : 'Toggle enabled state'}>
            <span className={`w-1.5 h-1.5 rounded-full ${ch.status === 'active' ? 'bg-emerald-500' : 'bg-secondary/40'}`} />
            <span>{ch.status === 'active' ? (isZh ? '已启用' : 'Enabled') : (isZh ? '已停用' : 'Disabled')}</span>
          </button>
        </td>
      )}
      {isVisible('health') && (
        <td className="ui-td">
          <span className={`inline-flex items-center space-x-1 rounded-md border px-1.5 py-0.5 text-xs font-medium ${healthMeta.cls}`} title={buildHealthDetail(ch, probe, isZh)}>
            <span className={`w-1.5 h-1.5 rounded-full ${healthMeta.dot}`} />
            <span>{isZh ? healthMeta.zh : healthMeta.en}</span>
          </span>
        </td>
      )}
      {isVisible('latency') && <ChannelLatencyCell probe={probe} isZh={isZh} />}
      <ChannelRowActions {...{ ch, handleDeleteChannel, handleEditChannel, handleTestChannel, isZh, testingId }} />
    </tr>
  );
}

export function ChannelTableEmptyRow({ hasActiveFilters, isZh, resetFilters, visibleColumnCount }) {
  return (
    <tr>
      <td colSpan={visibleColumnCount} className="py-10 text-center">
        {hasActiveFilters ? (
          <div className="flex flex-col items-center justify-center gap-2">
            <span className="ui-meta">{isZh ? '没有服务商匹配当前筛选条件' : 'No channels match the current filters'}</span>
            <button onClick={resetFilters} className="ui-btn-secondary ui-btn-sm">{isZh ? '清除筛选' : 'Clear filters'}</button>
          </div>
        ) : (
          <span className="ui-meta">{isZh ? '暂无可显示的服务商' : 'No channels to display'}</span>
        )}
      </td>
    </tr>
  );
}
