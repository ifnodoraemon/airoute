// Pure query builders, facet normalization, and paginated export helper for
// audit-log requests (shared by useLogsData).

// The repository caps a single log request at this many rows.
export const EXPORT_PAGE_SIZE = 200;

// Ceiling for the CSV export, so a pathological filter cannot pull an unbounded
// result set.
export const EXPORT_MAX_ROWS = 5000;

const CORRELATION_FIELDS = ['trace_id', 'chat_id', 'session_id'];

export function normalizeCorrelationField(value) {
  return CORRELATION_FIELDS.includes(value) ? value : 'session_id';
}

export function correlationFilterLabel(value, isZh) {
  const field = normalizeCorrelationField(value);
  if (field === 'trace_id') return 'Trace ID';
  if (field === 'chat_id') return isZh ? '对话 ID' : 'Chat ID';
  return isZh ? '会话 ID' : 'Session ID';
}

export function normalizeLogFacets(facets) {
  return {
    models: Array.isArray(facets?.models) ? facets.models : [],
    channels: Array.isArray(facets?.channels) ? facets.channels : [],
  };
}

function appendFacetParams(params, source) {
  if (source.model && source.model !== 'all') params.set('model', source.model);
  if (source.channel && source.channel !== 'all') params.set('channel', source.channel);
  if (source.status && source.status !== 'all') params.set('status', source.status);
  if (source.cache && source.cache !== 'all') params.set('cache', source.cache);
  if (source.latency && source.latency !== 'all') params.set('latency', source.latency);
}

export function resolveLogTimeBounds({ range, start, end, now = new Date(), pinEnd = false }) {
  let startTime = '';
  let endTime = '';
  if (range === '1h') {
    startTime = new Date(now.getTime() - 3600000).toISOString();
    if (pinEnd) endTime = now.toISOString();
  } else if (range === 'today') {
    startTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString();
    if (pinEnd) endTime = now.toISOString();
  } else if (range === '7d') {
    startTime = new Date(now.getTime() - 7 * 86400000).toISOString();
    if (pinEnd) endTime = now.toISOString();
  } else if (range === 'custom') {
    if (start) startTime = new Date(start).toISOString();
    if (end) endTime = new Date(end).toISOString();
  }
  return { startTime, endTime };
}

export function resolveLogOffset(override, currentOffset) {
  // Explicit override.offset wins; filter overrides reset to page 1; plain polls
  // stay on the currently viewed page.
  const filterReset =
    override.timeRange !== undefined ||
    override.sessionFilter !== undefined ||
    override.keyId !== undefined ||
    override.q !== undefined;
  return override.offset !== undefined
    ? override.offset
    : (filterReset ? 0 : currentOffset);
}

export function buildLogsQuery({
  range,
  session,
  start,
  end,
  current = {},
  override = {},
  currentOffset = 0,
  pageSize = 50,
  now = new Date(),
}) {
  const params = new URLSearchParams();
  params.set('limit', String(pageSize));
  const offset = resolveLogOffset(override, currentOffset);
  params.set('offset', String(offset));

  const timeRange = override.timeRange !== undefined ? override.timeRange : range;
  const sessionFilter = override.sessionFilter !== undefined ? override.sessionFilter : session;
  const correlationKey = normalizeCorrelationField(override.correlationType ?? current.correlation_type);
  if (sessionFilter && sessionFilter.trim()) {
    params.set(correlationKey, sessionFilter.trim());
  }

  const keyId = override.keyId !== undefined ? override.keyId : current.key_id;
  if (keyId) params.set('key_id', String(keyId));

  const keyword = override.q !== undefined ? override.q : current.q;
  if (keyword && keyword.trim()) params.set('q', keyword.trim());
  appendFacetParams(params, current);

  const customStart = override.customStartTime !== undefined ? override.customStartTime : start;
  const customEnd = override.customEndTime !== undefined ? override.customEndTime : end;
  const { startTime, endTime } = resolveLogTimeBounds({
    range: timeRange,
    start: customStart,
    end: customEnd,
    now,
    pinEnd: false,
  });
  if (startTime) params.set('start_time', startTime);
  if (endTime) params.set('end_time', endTime);

  // Stable query signature used to invalidate row selections when the operator
  // pages away or changes a filter, while preserving selections across polls.
  const selectionSignature = [
    offset, timeRange, start, end, sessionFilter, keyId, keyword,
    current.model, current.channel, current.status, current.cache, current.latency,
    correlationKey,
  ].map((value) => (value === undefined || value === null ? '' : String(value))).join('\u0001');

  return { params, offset, selectionSignature };
}

export function buildExportPageParams({ facets, pageOffset, pageLimit, startTime, endTime }) {
  const params = new URLSearchParams();
  params.set('limit', String(pageLimit));
  params.set('offset', String(pageOffset));
  // Exports walk pages of rows; totals and facets are not part of the CSV.
  params.set('count', '0');
  params.set('facets', '0');
  if (facets.q && facets.q.trim()) params.set('q', facets.q.trim());
  appendFacetParams(params, facets);
  if (facets.session && facets.session.trim()) {
    params.set(normalizeCorrelationField(facets.correlation_type), facets.session.trim());
  }
  if (facets.key_id) params.set('key_id', String(facets.key_id));
  if (startTime) params.set('start_time', startTime);
  if (endTime) params.set('end_time', endTime);
  return params;
}

export async function fetchPaginatedLogsForExport({
  apiFetch,
  facets = {},
  maxRows = EXPORT_MAX_ROWS,
  onProgress,
  isCancelled,
}) {
  const collected = [];
  let offset = 0;
  let truncated = false;
  // Freeze the relative window once so boundaries cannot drift mid-export.
  const { startTime, endTime } = resolveLogTimeBounds({
    range: facets.range,
    start: facets.start,
    end: facets.end,
    now: new Date(),
    pinEnd: true,
  });

  const fetchExportPage = async (pageOffset, pageLimit) => {
    const params = buildExportPageParams({ facets, pageOffset, pageLimit, startTime, endTime });
    const res = await apiFetch(`/api/v1/admin/logs?${params.toString()}`);
    const data = await res.json();
    if (isCancelled()) throw new Error('Export cancelled: session changed');
    if (!res.ok || data.code !== 0) throw new Error(data.error || `Export failed (HTTP ${res.status})`);
    return data.data || [];
  };

  for (;;) {
    const batch = await fetchExportPage(offset, EXPORT_PAGE_SIZE);
    collected.push(...batch);
    if (onProgress) onProgress({ collected: Math.min(collected.length, maxRows), maxRows });
    if (batch.length < EXPORT_PAGE_SIZE) break;
    if (collected.length >= maxRows) {
      // Probe one row past the page boundary so exact-cap exports are not
      // reported as truncated.
      const nextRow = await fetchExportPage(offset + EXPORT_PAGE_SIZE, 1);
      truncated = collected.length > maxRows || nextRow.length > 0;
      break;
    }
    offset += EXPORT_PAGE_SIZE;
  }

  return { rows: collected.slice(0, maxRows), truncated };
}
