import { Plus, RefreshCw, Radio, FileCode } from 'lucide-react';

export default function McpHeader({
  fetchServersAndSettings, handleOpenProbe, isZh, loading, setAddServerModalOpen, setConfigModalOpen,
  setEditingServerId, setNewServer, setSelectedServerForConfig
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="ui-page-title">{isZh ? 'MCP 广场' : 'MCP Hub'}</h1>
          <span className="px-2 py-0.5 text-[11px] font-mono font-medium rounded-md bg-brand-selected text-brand-active border border-brand/25">
            JSON-RPC 2.0
          </span>
        </div>
        <p className="ui-page-subtitle">
          {isZh ? '连接外部系统与协议扩展，支持 SSE 与 Stdio 双向传输。' : 'Connect external tools and protocol servers via SSE and Stdio.'}
        </p>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={() => handleOpenProbe(null)} className="ui-btn-secondary">
          <Radio className="w-3.5 h-3.5 text-brand-active" />
          {isZh ? '协议探针' : 'Protocol Probe'}
        </button>
        <button
          type="button"
          onClick={() => { setSelectedServerForConfig(null); setConfigModalOpen(true); }}
          className="ui-btn-secondary"
        >
          <FileCode className="w-3.5 h-3.5 text-brand-active" />
          {isZh ? '客户端配置' : 'Client Config'}
        </button>
        <button
          type="button"
          onClick={() => { setEditingServerId(''); setNewServer({ id: '', name: '', description: '', category: 'dev', transport: 'stdio', endpoint: '', author: 'Community', version: '1.0.0', tools: '', prompts: '', resources: '', env_vars: '', enabled: true }); setAddServerModalOpen(true); }}
          className="ui-btn-primary"
        >
          <Plus className="w-3.5 h-3.5" />
          {isZh ? '接入新服务' : 'Add Server'}
        </button>
        <button
          type="button"
          onClick={fetchServersAndSettings}
          disabled={loading}
          className="ui-btn-secondary p-2"
          aria-label={isZh ? '刷新服务状态' : 'Refresh Server Status'}
          title={isZh ? '刷新服务状态' : 'Refresh Server Status'}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-secondary ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}
