import ChangeHistory from './logs/ChangeHistory';
import useSystemLogStream, { MAX_LOG_BUFFER } from '../hooks/useSystemLogStream';
import SystemLogToolbar from './logs/SystemLogToolbar';
import SystemLogStream from './logs/SystemLogStream';
import SystemLogInspector from './logs/SystemLogInspector';

function SystemLogStatusBar({
  filteredCount,
  visibleCount,
  totalCount,
  connected,
  reconnectAttempt,
  searchQuery,
  isZh,
}) {
  const statusText = connected
    ? (isZh ? '实时流正常' : 'Live stream OK')
    : reconnectAttempt > 0
      ? (isZh ? `实时流断开，重连中 (#${reconnectAttempt})` : `Stream lost, reconnecting (#${reconnectAttempt})`)
      : (isZh ? '正在连接实时流…' : 'Connecting live stream…');

  return (
    <div className="bg-white/[0.04] px-4 py-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 shrink-0 tabular-nums">
      <div className="flex items-center space-x-3">
        <span>{isZh ? `已加载: ${filteredCount} 条` : `Showing: ${filteredCount} entries`}</span>
        {filteredCount > visibleCount && (
          <>
            <span>·</span>
            <span>{isZh ? `渲染: 最近 ${visibleCount} 条` : `Rendered: latest ${visibleCount}`}</span>
          </>
        )}
        <span>·</span>
        <span>
          {isZh
            ? `内存缓冲池: ${totalCount} / ${MAX_LOG_BUFFER}`
            : `Ring Buffer: ${totalCount}/${MAX_LOG_BUFFER}`}
        </span>
      </div>
      <div className="flex items-center space-x-2">
        <span className={connected ? 'text-emerald-400' : 'text-amber-400'}>{statusText}</span>
        {searchQuery && (
          <span className="text-blue-300">
            {isZh ? `过滤词: "${searchQuery}"` : `Filtered by "${searchQuery}"`}
          </span>
        )}
      </div>
    </div>
  );
}

function SystemLogMainArea({ stream, isZh }) {
  return (
    <div className="flex-1 flex overflow-hidden">
      <SystemLogStream
        containerRef={stream.consoleContainerRef}
        onScroll={stream.handleConsoleScroll}
        loading={stream.loading}
        totalCount={stream.logs.length}
        filteredCount={stream.filteredLogs.length}
        visibleLogs={stream.visibleLogs}
        selectedLog={stream.selectedLog}
        onSelectLog={stream.setSelectedLog}
        isZh={isZh}
      />

      {stream.selectedLog && (
        <SystemLogInspector
          log={stream.selectedLog}
          onClose={() => stream.setSelectedLog(null)}
          isZh={isZh}
        />
      )}
    </div>
  );
}

export default function SystemLogConsole({
  adminFetch, initialTraceId = '',
  onClose,
  showToast,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const stream = useSystemLogStream({ adminFetch, initialTraceId, showToast, isZh });

  return (
    <div className="flex flex-col h-[750px] max-h-[85vh] bg-code-bg text-code-text rounded-2xl border border-slate-800 shadow-2xl overflow-hidden font-mono text-xs">
      <ChangeHistory adminFetch={adminFetch} isZh={isZh} />
      <SystemLogToolbar
        connected={stream.connected}
        reconnectAttempt={stream.reconnectAttempt}
        isPaused={stream.isPaused}
        onTogglePause={() => stream.setIsPaused((prev) => !prev)}
        loading={stream.loading}
        onRefresh={stream.fetchRecentLogs}
        copiedId={stream.copiedId}
        onCopy={stream.handleCopyLogs}
        onClear={stream.handleClear}
        onClose={onClose}
        selectedLevel={stream.selectedLevel}
        onSelectLevel={stream.setSelectedLevel}
        selectedCategory={stream.selectedCategory}
        onSelectCategory={stream.setSelectedCategory}
        searchQuery={stream.searchQuery}
        onSearchChange={stream.setSearchQuery}
        isZh={isZh}
      />

      <SystemLogMainArea stream={stream} isZh={isZh} />

      <SystemLogStatusBar
        filteredCount={stream.filteredLogs.length}
        visibleCount={stream.visibleLogs.length}
        totalCount={stream.logs.length}
        connected={stream.connected}
        reconnectAttempt={stream.reconnectAttempt}
        searchQuery={stream.searchQuery}
        isZh={isZh}
      />
    </div>
  );
}
