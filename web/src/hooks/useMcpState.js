import { useState, useEffect, useCallback } from 'react';
import useModalA11y from './useModalA11y';
import { resolveGatewayUrl } from '../config';

const INITIAL_NEW_SERVER = {
  id: '',
  name: '',
  description: '',
  category: 'dev',
  transport: 'stdio',
  endpoint: '',
  author: 'Community',
  version: '1.0.0',
  tools: '',
  prompts: '',
  resources: '',
  env_vars: '',
  enabled: true,
};

const INITIAL_MCP_SETTINGS = {
  mcp_enabled: true,
  enabled_skills_count: 6,
  active_tools_count: 9,
  servers_total: 8,
  servers_enabled: 7,
};

function useMcpServerFormState() {
  const [addServerModalOpen, setAddServerModalOpen] = useState(false);
  const [editingServerId, setEditingServerId] = useState('');
  const [savingServer, setSavingServer] = useState(false);
  const [newServer, setNewServer] = useState(INITIAL_NEW_SERVER);
  return {
    addServerModalOpen, editingServerId, newServer, savingServer,
    setAddServerModalOpen, setEditingServerId, setNewServer, setSavingServer,
  };
}

function useMcpProbeState(getDefaultArgsForTool) {
  const [probeModalOpen, setProbeModalOpen] = useState(false);
  const [probeServer, setProbeServer] = useState(null);
  const [probeMethod, setProbeMethod] = useState('server/discover');
  const [probeToolName, setProbeToolName] = useState('airoute_data_redact');
  const [probeToolArgs, setProbeToolArgs] = useState(getDefaultArgsForTool('airoute_data_redact'));
  const [probeRunning, setProbeRunning] = useState(false);
  const [probeResult, setProbeResult] = useState(null);
  const [probeLatency, setProbeLatency] = useState(null);
  const [probeHttpStatus, setProbeHttpStatus] = useState(null);
  const [lastSentPayload, setLastSentPayload] = useState(null);
  const probeFailed = !!probeResult?.error || !!probeResult?.result?.isError || probeHttpStatus >= 400;
  return {
    lastSentPayload, probeFailed, probeHttpStatus, probeLatency, probeMethod, probeModalOpen,
    probeResult, probeRunning, probeServer, probeToolArgs, probeToolName,
    setLastSentPayload, setProbeHttpStatus, setProbeLatency, setProbeMethod, setProbeModalOpen,
    setProbeResult, setProbeRunning, setProbeServer, setProbeToolArgs, setProbeToolName,
  };
}

export default function useMcpState({ getDefaultArgsForTool }) {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingServer, setTogglingServer] = useState({});
  const [copiedKey, setCopiedKey] = useState('');
  // Fields start empty rather than pre-filling a stored credential.
  const getInitialToken = useCallback(() => '', []);
  const [probeToken, setProbeToken] = useState('');
  const [configToken, setConfigToken] = useState('');
  const [requestViewTab, setRequestViewTab] = useState('wire'); // 'wire' | 'json' | 'curl'
  const [mcpSettings, setMcpSettings] = useState(INITIAL_MCP_SETTINGS);
  const [togglingGlobal, setTogglingGlobal] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [activeConfigClient, setActiveConfigClient] = useState('cursor');
  const [selectedServerForConfig, setSelectedServerForConfig] = useState(null);

  useEffect(() => {
    const initTok = getInitialToken();
    if (!probeToken && initTok) setProbeToken(initTok);
    if (!configToken && initTok) setConfigToken(initTok);
  }, [getInitialToken, probeToken, configToken]);

  const serverForm = useMcpServerFormState();
  const probeState = useMcpProbeState(getDefaultArgsForTool);
  useModalA11y(configModalOpen, () => setConfigModalOpen(false));
  useModalA11y(serverForm.addServerModalOpen, () => serverForm.setAddServerModalOpen(false));
  useModalA11y(probeState.probeModalOpen, () => probeState.setProbeModalOpen(false));

  const sseUrl = resolveGatewayUrl(mcpSettings?.sse_endpoint || '/mcp/sse');
  const messagesUrl = resolveGatewayUrl(mcpSettings?.messages_endpoint || '/mcp/messages');

  return {
    activeConfigClient, configModalOpen, configToken, copiedKey, getInitialToken, loading,
    mcpSettings, messagesUrl, probeToken, requestViewTab, searchQuery, selectedCategory,
    selectedServerForConfig, servers, setActiveConfigClient, setConfigModalOpen, setConfigToken,
    setCopiedKey, setLoading, setMcpSettings, setProbeToken, setRequestViewTab, setSearchQuery,
    setSelectedCategory, setSelectedServerForConfig, setServers, setTogglingGlobal, setTogglingServer,
    sseUrl, togglingGlobal, togglingServer, ...serverForm, ...probeState,
  };
}
