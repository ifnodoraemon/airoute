// Formatting and CSV export helpers for the audit logs table.

// Same-day rows show time only; older days get a compact date prefix.
export function formatLogTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return sameDay
    ? hm
    : `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hm}`;
}

// Durations past one second read better in seconds.
export function formatDuration(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`;
}

// Real decoding / generation speed (tokens per second).
export function getLogTPS(log) {
  if (!log.completion_tokens || log.completion_tokens <= 0) return '-';
  const durationMs = log.duration_ms || 0;
  const ttftMs = log.ttft_ms || 0;
  const genDurationMs = (durationMs > ttftMs && ttftMs > 0) ? (durationMs - ttftMs) : durationMs;
  if (genDurationMs <= 0) return '-';
  const tps = (log.completion_tokens * 1000.0) / genDurationMs;
  return tps.toFixed(1);
}

// Prompt tokens excluding cached prefix tokens.
export function getUncachedPrompt(log) {
  const prompt = log.prompt_tokens || 0;
  const cached = log.cached_tokens || 0;
  return prompt >= cached ? prompt - cached : prompt;
}

const CSV_HEADERS_ZH = [
  'ID',
  '请求时间',
  'Trace ID',
  '会话 ID',
  '对话 ID',
  '请求模型',
  '命中渠道',
  '路由轨迹',
  '租户/密钥',
  '未缓存输入Token',
  '输出Token',
  '缓存Token',
  '生成速率(TPS)',
  '扣减费用(元)',
  '耗时(ms)',
  '首字时延(ms)',
  'HTTP状态码',
  '异常说明',
];

const CSV_HEADERS_EN = [
  'ID',
  'Request Time',
  'Trace ID',
  'Session ID',
  'Chat ID',
  'Model',
  'Channel Provider',
  'Route Path',
  'Tenant/Key',
  'Uncached Prompt Tokens',
  'Completion Tokens',
  'Cached Tokens',
  'Tokens Per Second (TPS)',
  'Cost (CNY)',
  'Duration (ms)',
  'TTFT (ms)',
  'HTTP Status',
  'Error Message',
];

export function buildLogsCsvPayload(exportRows, isZh) {
  const headers = isZh ? CSV_HEADERS_ZH : CSV_HEADERS_EN;

  const rows = exportRows.map((l) => [
    l.id,
    l.created_at || '',
    l.trace_id || '',
    l.session_id || '',
    l.chat_id || '',
    l.model || '',
    l.channel || '',
    l.channel_trail || '',
    l.tenant_id || '',
    getUncachedPrompt(l),
    l.completion_tokens || 0,
    l.cached_tokens || 0,
    getLogTPS(l),
    (l.cost || 0).toFixed(4),
    l.duration_ms || 0,
    l.ttft_ms || 0,
    l.status_code || 200,
    l.error_message || '',
  ]);

  return { headers, rows };
}

export function downloadCsvFile(csvContent, filename) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
