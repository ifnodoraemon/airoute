import { Cpu, Search } from 'lucide-react';
import { TOOL_TEMPLATES, getToolInfo, getGroupLabel, getDefaultArgsForTool } from '../lib/mcpToolMetadata';
import useMcpPresentation from '../hooks/useMcpPresentation';
import useMcpProbe from '../hooks/useMcpProbe';
import useMcpServers from '../hooks/useMcpServers';
import useMcpState from '../hooks/useMcpState';
import McpProbeModal from './McpProbeModal';
import McpHeader from './McpHeader';
import McpMetrics from './McpMetrics';
import McpServerCards from './McpServerCards';
import McpConfigModal from './McpConfigModal';
import McpRegistrationModal from './McpRegistrationModal';

function McpFilterBar({ categories, selectedCategory, setSelectedCategory, searchQuery, setSearchQuery, isZh }) {
  return (
    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-surface p-2.5 rounded-2xl border border-light shadow-2xs">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none px-1">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id} onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap transition-all ${active ? 'bg-brand text-white shadow-xs font-semibold' : 'text-secondary hover:bg-subtle'}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>
      <div className="relative min-w-[240px] px-1">
        <Search className="w-4 h-4 text-secondary absolute left-3.5 top-2.5" />
        <input
          type="text"
          placeholder={isZh ? '搜索 MCP 服务或能力...' : 'Search MCP servers or tools...'}
          value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-light bg-subtle text-primary placeholder-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand shadow-2xs"
        />
      </div>
    </div>
  );
}

function McpEmptyState({ isZh }) {
  return (
    <div className="p-16 text-center bg-surface rounded-2xl border border-dashed border-light shadow-2xs">
      <Cpu className="w-10 h-10 text-secondary/40 mx-auto mb-3" />
      <p className="text-sm font-semibold text-primary">
        {isZh ? '未找到匹配的 MCP 服务' : 'No matching MCP servers found'}
      </p>
      <p className="ui-meta mt-1.5">
        {isZh ? '可在上方切换分类筛选，或点击右上角「接入新服务」进行自定义配置' : 'Switch category filters above or click "Add Server" to configure'}
      </p>
    </div>
  );
}

function McpModals({ state, serverActions, probeActions, presentation, isZh }) {
  return (
    <>
      {state.configModalOpen && (
        <McpConfigModal {...{
          activeConfigClient: state.activeConfigClient, configToken: state.configToken, copiedKey: state.copiedKey,
          getClaudeConfig: presentation.getClaudeConfig, getClineConfig: presentation.getClineConfig,
          getCurlSnippet: presentation.getCurlSnippet, getCursorConfig: presentation.getCursorConfig,
          getPythonSnippet: presentation.getPythonSnippet, handleCopyText: presentation.handleCopyText, isZh,
          selectedServerForConfig: state.selectedServerForConfig, setActiveConfigClient: state.setActiveConfigClient,
          setConfigModalOpen: state.setConfigModalOpen, setConfigToken: state.setConfigToken,
        }} />
      )}
      {state.addServerModalOpen && (
        <McpRegistrationModal {...{
          editingServerId: state.editingServerId, handleCreateServer: serverActions.handleCreateServer, isZh,
          newServer: state.newServer, savingServer: state.savingServer,
          setAddServerModalOpen: state.setAddServerModalOpen, setNewServer: state.setNewServer,
        }} />
      )}
      {state.probeModalOpen && (
        <McpProbeModal {...{
          TOOL_TEMPLATES, copiedKey: state.copiedKey, getCurlRequestText: probeActions.getCurlRequestText,
          getCurrentRpcPayload: probeActions.getCurrentRpcPayload, getGroupLabel, getToolInfo,
          getWireRequestText: probeActions.getWireRequestText, handleCopyText: presentation.handleCopyText,
          handleRunProbe: probeActions.handleRunProbe, handleSelectTool: probeActions.handleSelectTool, isZh,
          lastSentPayload: state.lastSentPayload, messagesUrl: state.messagesUrl, probeFailed: state.probeFailed,
          probeHttpStatus: state.probeHttpStatus, probeLatency: state.probeLatency, probeMethod: state.probeMethod,
          probeResult: state.probeResult, probeRunning: state.probeRunning, probeServer: state.probeServer,
          probeToken: state.probeToken, probeToolArgs: state.probeToolArgs, probeToolName: state.probeToolName,
          requestViewTab: state.requestViewTab, servers: state.servers, setProbeMethod: state.setProbeMethod,
          setProbeModalOpen: state.setProbeModalOpen, setProbeServer: state.setProbeServer,
          setProbeToken: state.setProbeToken, setProbeToolArgs: state.setProbeToolArgs,
          setRequestViewTab: state.setRequestViewTab,
        }} />
      )}
    </>
  );
}

export default function McpIntegrationView({ adminFetch, onCopy, showToast, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const state = useMcpState({ getDefaultArgsForTool });
  const serverActions = useMcpServers({ ...state, adminFetch, isZh, showToast });
  const probeActions = useMcpProbe({ ...state, getDefaultArgsForTool, isZh, showToast });
  const presentation = useMcpPresentation({ ...state, isZh, onCopy, showToast });

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <McpHeader {...{
        fetchServersAndSettings: serverActions.fetchServersAndSettings,
        handleOpenProbe: probeActions.handleOpenProbe, isZh, loading: state.loading,
        setAddServerModalOpen: state.setAddServerModalOpen, setConfigModalOpen: state.setConfigModalOpen,
        setEditingServerId: state.setEditingServerId, setNewServer: state.setNewServer,
        setSelectedServerForConfig: state.setSelectedServerForConfig,
      }} />
      <McpMetrics {...{
        copiedKey: state.copiedKey, handleCopyText: presentation.handleCopyText,
        handleToggleGlobalMcp: serverActions.handleToggleGlobalMcp, isZh, mcpSettings: state.mcpSettings,
        onlineServersCount: presentation.onlineServersCount, servers: state.servers, sseUrl: state.sseUrl,
        togglingGlobal: state.togglingGlobal, totalToolsCount: presentation.totalToolsCount,
      }} />
      <McpFilterBar
        categories={presentation.categories} selectedCategory={state.selectedCategory}
        setSelectedCategory={state.setSelectedCategory} searchQuery={state.searchQuery}
        setSearchQuery={state.setSearchQuery} isZh={isZh}
      />
      {presentation.filteredServers.length === 0 ? (
        <McpEmptyState isZh={isZh} />
      ) : (
        <McpServerCards {...{
          filteredServers: presentation.filteredServers, handleDeleteServer: serverActions.handleDeleteServer,
          handleOpenProbe: probeActions.handleOpenProbe, handleToggleServer: serverActions.handleToggleServer, isZh,
          setAddServerModalOpen: state.setAddServerModalOpen, setConfigModalOpen: state.setConfigModalOpen,
          setEditingServerId: state.setEditingServerId, setNewServer: state.setNewServer,
          setSelectedServerForConfig: state.setSelectedServerForConfig, togglingServer: state.togglingServer,
        }} />
      )}
      <McpModals state={state} serverActions={serverActions} probeActions={probeActions} presentation={presentation} isZh={isZh} />
    </div>
  );
}
