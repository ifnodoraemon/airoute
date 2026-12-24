import { Terminal, Check, Copy, Send, CheckCircle2 } from 'lucide-react';

function McpProbeRequestPane({
  copiedKey, getCurlRequestText, getCurrentRpcPayload, getWireRequestText, handleCopyText, isZh,
  lastSentPayload, messagesUrl, probeToken, requestViewTab, setRequestViewTab,
}) {
  const jsonText = JSON.stringify(lastSentPayload || getCurrentRpcPayload(), null, 2);
  const currentText = requestViewTab === 'wire' ? getWireRequestText() : requestViewTab === 'json' ? jsonText : getCurlRequestText();
  const tabs = [
    { id: 'wire', label: isZh ? 'HTTP报文' : 'Wire' },
    { id: 'json', label: 'JSON-RPC' },
    { id: 'curl', label: 'cURL' },
  ];
  return (
    <div className="flex flex-col space-y-1.5">
      <div className="flex items-center justify-between text-xs font-semibold text-primary">
        <div className="flex items-center gap-1.5">
          <span className="flex items-center gap-1 text-brand-active">
            <Send className="w-3.5 h-3.5" />
            {isZh ? '发送请求报文' : 'Request Payload'}
          </span>
          <div className="flex items-center bg-subtle rounded-lg p-0.5 ml-1 text-xs">
            {tabs.map((tab) => (
              <button
                key={tab.id} type="button" onClick={() => setRequestViewTab(tab.id)}
                className={`px-1.5 py-0.5 rounded-sm ${requestViewTab === tab.id ? 'bg-surface text-brand-active shadow-xs font-medium' : 'text-secondary hover:text-primary'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button" onClick={() => handleCopyText(currentText, 'probe-req')}
          className="inline-flex items-center gap-1 text-xs font-normal text-secondary hover:text-brand-active transition-colors"
        >
          {copiedKey === 'probe-req' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          {isZh ? '复制请求' : 'Copy Request'}
        </button>
      </div>
      <div className="bg-code-bg text-code-text p-3.5 rounded-xl font-mono text-xs overflow-x-auto min-h-[170px] max-h-64 border border-light inset-shadow-sm">
        <pre className="whitespace-pre-wrap leading-relaxed">{currentText}</pre>
      </div>
      <div className="text-xs text-secondary flex items-center justify-between">
        <span>{isZh ? `传输端点: POST ${messagesUrl}` : `Endpoint: POST ${messagesUrl}`}</span>
        <span>{isZh ? (probeToken ? '鉴权: Bearer Token (已配置)' : '鉴权: 未配置 Token') : (probeToken ? 'Auth: Bearer Token' : 'Auth: None')}</span>
      </div>
    </div>
  );
}

function McpProbeResponsePane({ copiedKey, handleCopyText, isZh, probeFailed, probeHttpStatus, probeLatency, probeResult }) {
  return (
    <div className="flex flex-col space-y-1.5">
      <div className="flex items-center justify-between text-xs font-semibold text-primary">
        <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {isZh ? `接收响应 (${probeHttpStatus ? `HTTP ${probeHttpStatus}` : '等待请求'})` : `Response Payload (${probeHttpStatus ? `HTTP ${probeHttpStatus}` : 'Pending'})`}
        </span>
        {probeResult && (
          <button
            type="button" onClick={() => handleCopyText(JSON.stringify(probeResult, null, 2), 'probe-res')}
            className="inline-flex items-center gap-1 text-xs font-normal text-secondary hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
          >
            {copiedKey === 'probe-res' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {isZh ? '复制响应' : 'Copy Response'}
          </button>
        )}
      </div>
      <div className="bg-code-bg text-code-text p-3.5 rounded-xl font-mono text-xs overflow-x-auto min-h-[170px] max-h-64 border border-light inset-shadow-sm flex flex-col justify-start">
        {probeResult ? (
          <pre className="whitespace-pre-wrap leading-relaxed">{JSON.stringify(probeResult, null, 2)}</pre>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-secondary text-center py-8">
            <Terminal className="w-8 h-8 mb-2 opacity-50 text-brand-active" />
            <p className="text-xs font-medium text-code-text/80">{isZh ? '等待发送探针' : 'Awaiting Probe Execution'}</p>
            <p className="text-xs text-code-text/60 mt-1">{isZh ? '点击上方“发送 JSON-RPC 2.0 报文”发起实时调用测试' : 'Click "Send JSON-RPC 2.0 Request" above to test live execution'}</p>
          </div>
        )}
      </div>
      <div className="text-xs text-secondary flex items-center justify-between font-mono tabular-nums">
        <span>{isZh ? `网关延迟: ${probeLatency !== null ? `${probeLatency} ms` : '--'}` : `Latency: ${probeLatency !== null ? `${probeLatency} ms` : '--'}`}</span>
        <span>{isZh ? `状态: ${probeResult ? (probeFailed ? '调用失败' : '成功返回') : '待调用'}` : `Status: ${probeResult ? (probeFailed ? 'Failed' : 'Success') : 'Pending'}`}</span>
      </div>
    </div>
  );
}

export default function McpProbeTrace(props) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
      <McpProbeRequestPane {...props} />
      <McpProbeResponsePane {...props} />
    </div>
  );
}
