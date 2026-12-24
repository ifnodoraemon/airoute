import { Plus, RefreshCw, Radio, FileCode } from 'lucide-react';

export default function McpHeader({
  fetchServersAndSettings, handleOpenProbe, isZh, loading, setAddServerModalOpen, setConfigModalOpen,
  setEditingServerId, setNewServer, setSelectedServerForConfig
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-light">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight text-primary">
            {isZh ? 'Model Context Protocol (MCP) 广场' : 'Model Context Protocol (MCP) Hub'}
          </h1>
          <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-brand-selected text-brand-active border border-brand/25">
            JSON-RPC 2.0
          </span>
        </div>
        <p className="text-xs text-secondary mt-1.5">
          {isZh ? '连接外部系统与协议扩展，支持 SSE 与 Stdio 双向传输，提供统一鉴权、安全脱敏与客户端无缝对接。' : 'Connect external tools and protocol servers via SSE & Stdio with unified auth, data redaction, and client integration.'}
        </p>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        <button
          onClick={() => handleOpenProbe(null)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-primary bg-surface border border-light rounded-xl hover:bg-subtle transition-colors shadow-2xs"
        >
          <Radio className="w-3.5 h-3.5 text-brand-active" />
          {isZh ? '协议探针' : 'Protocol Probe'}
        </button>
        <button
          onClick={() => { setSelectedServerForConfig(null); setConfigModalOpen(true); }}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-primary bg-surface border border-light rounded-xl hover:bg-subtle transition-colors shadow-2xs"
        >
          <FileCode className="w-3.5 h-3.5 text-brand-active" />
          {isZh ? '客户端配置' : 'Client Config'}
        </button>
        <button
          onClick={() => { setEditingServerId(''); setNewServer({ id: '', name: '', description: '', category: 'dev', transport: 'stdio', endpoint: '', author: 'Community', version: '1.0.0', tools: '', prompts: '', resources: '', env_vars: '', enabled: true }); setAddServerModalOpen(true); }}
          className="ui-btn ui-btn-primary ui-btn-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          {isZh ? '接入新服务' : 'Add Server'}
        </button>
        <button
          onClick={fetchServersAndSettings}
          disabled={loading}
          className="p-2 text-secondary hover:text-primary rounded-xl border border-light bg-surface hover:bg-subtle transition-colors shadow-2xs"
          title={isZh ? '刷新服务状态' : 'Refresh Server Status'}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}
