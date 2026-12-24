import { Search, Terminal, X } from 'lucide-react';
import { LEVEL_OPTIONS, getCategoryOptions } from './SystemLogStyles';
import ToolbarActions from './SystemLogToolbarActions';

function ConnectionBadge({ connected, reconnectAttempt, isZh }) {
  const label = connected
    ? (isZh ? '实时已连接' : 'LIVE SSE')
    : reconnectAttempt > 0
      ? (isZh ? `重连中 #${reconnectAttempt}` : `RECONNECTING #${reconnectAttempt}`)
      : (isZh ? '连接中' : 'CONNECTING');

  return (
    <span
      className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-medium border tabular-nums ${
        connected
          ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/50'
          : 'bg-amber-950/60 text-amber-400 border-amber-800/50'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
        }`}
      />
      <span>{label}</span>
    </span>
  );
}

function ToolbarHeader({ connected, reconnectAttempt, isZh, actionProps }) {
  return (
    <div className="bg-white/[0.04] px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div className="flex items-center space-x-3">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-brand/20 text-blue-300 border border-brand/40">
            <Terminal className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-semibold text-code-text font-sans text-sm">
                {isZh ? '网关系统运行日志 (Live Tail)' : 'Gateway System Runtime Console'}
              </span>
              <ConnectionBadge connected={connected} reconnectAttempt={reconnectAttempt} isZh={isZh} />
            </div>
            <span className="text-[11px] text-slate-400 font-sans block mt-0.5">
              {isZh
                ? '支持内核事件、探活状态、断路器跳闸与集群同步秒级排障'
                : 'Live engine telemetry, health prober, circuit breakers & cluster sync'}
            </span>
          </div>
        </div>
      </div>

      <ToolbarActions {...actionProps} />
    </div>
  );
}

function LevelCategoryFilters({ selectedLevel, onSelectLevel, selectedCategory, onSelectCategory, isZh }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex items-center bg-code-bg p-0.5 rounded-lg border border-slate-800 text-[11px]">
        {LEVEL_OPTIONS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => onSelectLevel(lvl)}
            className={`px-2 py-0.5 rounded-md font-sans transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
              selectedLevel === lvl
                ? 'bg-brand text-white font-semibold shadow-xs'
                : 'text-slate-400 hover:text-code-text'
            }`}
          >
            {lvl}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {getCategoryOptions(isZh).map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={`px-2 py-0.5 rounded-md text-[11px] font-sans border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
              selectedCategory === cat.id
                ? 'bg-brand/20 text-blue-300 border-brand/60 font-medium'
                : 'bg-code-bg text-slate-400 border-slate-800 hover:border-brand/40 hover:text-code-text'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function LogSearchInput({ searchQuery, onSearchChange, isZh }) {
  return (
    <div className="relative min-w-[200px] sm:min-w-[260px]">
      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={isZh ? '搜索日志内容、Trace ID、渠道...' : 'Search logs, trace_id, channel...'}
        className="w-full bg-code-bg text-code-text placeholder-slate-500 text-xs pl-8 pr-7 py-1 rounded-lg border border-slate-800 focus:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label={isZh ? '清空搜索关键词' : 'Clear search query'}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

export default function SystemLogToolbar(props) {
  const {
    connected,
    reconnectAttempt,
    selectedLevel,
    onSelectLevel,
    selectedCategory,
    onSelectCategory,
    searchQuery,
    onSearchChange,
    isZh,
  } = props;

  return (
    <>
      <ToolbarHeader
        connected={connected}
        reconnectAttempt={reconnectAttempt}
        isZh={isZh}
        actionProps={props}
      />
      <div className="bg-white/[0.025] px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <LevelCategoryFilters
          selectedLevel={selectedLevel}
          onSelectLevel={onSelectLevel}
          selectedCategory={selectedCategory}
          onSelectCategory={onSelectCategory}
          isZh={isZh}
        />
        <LogSearchInput
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          isZh={isZh}
        />
      </div>
    </>
  );
}
