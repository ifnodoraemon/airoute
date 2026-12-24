const shellQuote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

function buildRpcPayload({ idSuffix, probeMethod, probeToolArgs, probeToolName, strict, isZh, showToast }) {
  if (probeMethod === 'server/discover') {
    return { jsonrpc: '2.0', id: 'probe-discover-' + idSuffix, method: 'server/discover', params: {} };
  }
  if (probeMethod === 'tools/list') {
    return { jsonrpc: '2.0', id: 'probe-list-' + idSuffix, method: 'tools/list', params: {} };
  }
  let parsedArgs = {};
  try {
    parsedArgs = JSON.parse(probeToolArgs);
  } catch (e) {
    if (strict) {
      if (showToast) showToast((isZh ? '工具参数 JSON 语法错误: ' : 'Tool argument JSON syntax error: ') + e.message, 'error');
      return null;
    }
    parsedArgs = { _syntax_hint: 'JSON 待补全' };
  }
  return {
    jsonrpc: '2.0',
    id: 'probe-call-' + idSuffix,
    method: 'tools/call',
    params: { name: probeToolName, arguments: parsedArgs },
  };
}

function formatWireRequestText(messagesUrl, payload, probeToken) {
  let path = '/mcp/messages';
  let host = typeof window !== 'undefined' && window.location?.host ? window.location.host : 'api.airoute.local';
  try {
    const u = new URL(messagesUrl, window.location.origin);
    path = u.pathname + (u.search || '');
    host = u.host;
  } catch (e) {
    // fallback
  }
  const token = probeToken?.trim() || 'YOUR_AIROUTE_KEY';
  return `POST ${path} HTTP/1.1\nHost: ${host}\nContent-Type: application/json\nAuthorization: Bearer ${token}\n\n${JSON.stringify(payload, null, 2)}`;
}

function formatCurlRequestText(messagesUrl, payload, probeToken) {
  const token = probeToken?.trim() || 'YOUR_AIROUTE_KEY';
  return `curl -X POST ${shellQuote(messagesUrl)} \\\n  -H "Content-Type: application/json" \\\n  -H ${shellQuote(`Authorization: Bearer ${token}`)} \\\n  -d ${shellQuote(JSON.stringify(payload))}`;
}

async function runMcpProbeRequest({
  isZh, messagesUrl, probeMethod, probeToken, probeToolArgs, probeToolName,
  setLastSentPayload, setProbeHttpStatus, setProbeLatency, setProbeResult, setProbeRunning, showToast,
}) {
  setProbeRunning(true);
  setProbeResult(null);
  setProbeHttpStatus(null);
  const start = performance.now();
  try {
    const rpcReq = buildRpcPayload({ idSuffix: Date.now(), isZh, probeMethod, probeToolArgs, probeToolName, showToast, strict: true });
    if (!rpcReq) return;
    setLastSentPayload(rpcReq);
    const headers = { 'Content-Type': 'application/json' };
    if (probeToken && probeToken.trim()) headers['Authorization'] = `Bearer ${probeToken.trim()}`;
    const res = await fetch(messagesUrl, { method: 'POST', headers, body: JSON.stringify(rpcReq) });
    setProbeHttpStatus(res.status);
    const data = await res.json();
    setProbeLatency(Math.round(performance.now() - start));
    setProbeResult(data);
  } catch (err) {
    setProbeLatency(Math.round(performance.now() - start));
    setProbeResult({
      jsonrpc: '2.0',
      id: 'error',
      error: { code: -32603, message: (isZh ? '探针请求失败: ' : 'Probe request failed: ') + err.message },
    });
  } finally {
    setProbeRunning(false);
  }
}

export default function useMcpProbe({
  getDefaultArgsForTool, getInitialToken, isZh, lastSentPayload, messagesUrl, probeMethod, probeServer,
  probeToken, probeToolArgs, probeToolName, setLastSentPayload, setProbeHttpStatus, setProbeLatency,
  setProbeMethod, setProbeModalOpen, setProbeResult, setProbeRunning, setProbeServer, setProbeToken,
  setProbeToolArgs, setProbeToolName, showToast,
}) {
  const getCurrentRpcPayload = () => buildRpcPayload({
    idSuffix: probeServer ? probeServer.id : 'core',
    probeMethod, probeToolArgs, probeToolName, strict: false,
  });

  const handleSelectTool = (name) => {
    setProbeToolName(name);
    setProbeToolArgs(getDefaultArgsForTool(name));
  };

  const handleOpenProbe = (server) => {
    setProbeServer(server);
    setProbeMethod(server ? 'tools/call' : 'server/discover');
    setProbeResult(null);
    setProbeLatency(null);
    setProbeHttpStatus(null);
    setLastSentPayload(null);
    const initialTool = (server && server.tools && server.tools.length > 0) ? server.tools[0] : 'airoute_data_redact';
    setProbeToolName(initialTool);
    setProbeToolArgs(getDefaultArgsForTool(initialTool));
    if (!probeToken) setProbeToken(getInitialToken());
    setProbeModalOpen(true);
  };

  const handleRunProbe = () => runMcpProbeRequest({
    isZh, messagesUrl, probeMethod, probeToken, probeToolArgs, probeToolName,
    setLastSentPayload, setProbeHttpStatus, setProbeLatency, setProbeResult, setProbeRunning, showToast,
  });

  const getWireRequestText = () => formatWireRequestText(messagesUrl, lastSentPayload || getCurrentRpcPayload(), probeToken);
  const getCurlRequestText = () => formatCurlRequestText(messagesUrl, lastSentPayload || getCurrentRpcPayload(), probeToken);

  return {
    getCurlRequestText, getCurrentRpcPayload, getWireRequestText, handleOpenProbe, handleRunProbe,
    handleSelectTool,
  };
}
