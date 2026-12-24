import { Copy } from 'lucide-react';
import ThinkingStatus from '../ThinkingStatus';
import { buildBillingFormula, computeTokenBreakdown } from '../../lib/logDetailMetrics';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function CorrelationIdRow({ label, value, fallback, emphasized = false, copyTitle, onCopy, actionLabel, onAction }) {
  return (
    <div className="p-3.5 flex items-center justify-between">
      <span className="text-secondary font-medium">{label}</span>
      <div className="flex items-center space-x-2">
        <span className={`font-mono text-xs text-primary ${emphasized ? 'font-semibold' : 'font-medium'}`}>
          {value || fallback}
        </span>
        {value && (
          <>
            <button
              type="button"
              onClick={() => onCopy(value)}
              className={`p-1 hover:bg-subtle rounded text-secondary hover:text-primary transition cursor-pointer ${FOCUS_RING}`}
              title={copyTitle}
              aria-label={copyTitle}
            >
              <Copy className="w-3 h-3" />
            </button>
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={onAction}
                className={`px-2 py-0.5 rounded-md bg-brand-selected hover:bg-brand/15 text-brand-active text-[11px] font-medium transition cursor-pointer ${FOCUS_RING}`}
              >
                {actionLabel}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CorrelationIdRows({ log, isZh, onCopyValue, onFilterBySession, onOpenTrace, onClose }) {
  return (
    <>
      <CorrelationIdRow
        label={isZh ? '链路追踪 ID (Trace ID)' : 'Trace ID'}
        value={log.trace_id}
        fallback={isZh ? '未生成' : 'N/A'}
        emphasized
        copyTitle={isZh ? '复制 Trace ID' : 'Copy Trace ID'}
        onCopy={onCopyValue}
        actionLabel={onFilterBySession ? (isZh ? '追踪全链路' : 'Trace Flow') : null}
        onAction={onFilterBySession ? () => {
          onFilterBySession(log.trace_id, 'trace_id');
          onClose();
        } : null}
      />
      {log.chat_id && (
        <CorrelationIdRow
          label={isZh ? '对话 ID (Chat ID)' : 'Chat ID'}
          value={log.chat_id}
          copyTitle={isZh ? '复制对话 ID' : 'Copy Chat ID'}
          onCopy={onCopyValue}
          actionLabel={onOpenTrace ? (isZh ? '查看快照' : 'Snapshot') : null}
          onAction={onOpenTrace ? () => {
            onOpenTrace(log.chat_id, 'chat_id');
            onClose();
          } : null}
        />
      )}
      {log.session_id && (
        <CorrelationIdRow
          label={isZh ? '会话 ID (Session ID)' : 'Session ID'}
          value={log.session_id}
          copyTitle={isZh ? '复制会话 ID' : 'Copy Session ID'}
          onCopy={onCopyValue}
          actionLabel={onFilterBySession ? (isZh ? '筛选此会话' : 'Filter Session') : null}
          onAction={onFilterBySession ? () => {
            onFilterBySession(log.session_id, 'session_id');
            onClose();
          } : null}
        />
      )}
    </>
  );
}

function TokenBreakdownRow({ tokens, usageSource, isZh }) {
  return (
    <div className="p-3.5 flex justify-between">
      <span className="text-secondary font-medium">{isZh ? 'Token 明细' : 'Token Breakdown'}</span>
      <span className="text-primary font-mono tabular-nums text-xs">
        {isZh ? '未缓存输入: ' : 'Uncached: '}
        <strong className="text-primary font-semibold">{tokens.uncachedPrompt.toLocaleString()}</strong> ·
        {isZh ? ' 输出: ' : ' Output: '}
        <strong className="text-primary font-semibold">{tokens.completionTokens.toLocaleString()}</strong> ·
        {isZh ? ' 缓存命中: ' : ' Cache read: '}
        <strong className="text-amber-600 dark:text-amber-400 font-semibold">{tokens.cachedTokens.toLocaleString()}</strong>
        {tokens.cacheWriteTokens > 0 && (
          <>
            {isZh ? ' · 缓存写入: ' : ' · Cache write: '}
            <strong className="text-brand-active font-semibold">{tokens.cacheWriteTokens.toLocaleString()}</strong>
          </>
        )}
        {usageSource === 'estimated' && (
          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 align-middle">
            {isZh ? '估算' : 'estimated'}
          </span>
        )}
      </span>
    </div>
  );
}

function BilledCostRow({ log, isZh }) {
  return (
    <div className="p-3.5 flex justify-between">
      <span className="text-secondary font-medium">{isZh ? '计费扣减' : 'Billed Cost'}</span>
      <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
        <span className="font-semibold text-primary">
          ¥{(log.cost || 0).toFixed(4)}
        </span>
        {log.is_off_peak && (
          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-subtle text-secondary border border-light">
            {isZh
              ? `闲时 (${Math.round((log.off_peak_discount || 0.5) * 10)}折)`
              : `Off-peak (${Math.round((1 - (log.off_peak_discount || 0.5)) * 100)}% off)`}
          </span>
        )}
        {log.cached_tokens > 0 ? (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            {isZh ? `缓存: ${log.cached_tokens} Tokens` : `Cache: ${log.cached_tokens} Tokens`}
          </span>
        ) : (
          <span className="ui-meta font-sans">{isZh ? '未命中缓存' : 'Cache miss'}</span>
        )}
      </div>
    </div>
  );
}

function BillingFormulaRow({ cost, formula, isZh }) {
  return (
    <div className="p-3.5 flex justify-between items-start gap-4">
      <span className="text-secondary font-medium shrink-0">{isZh ? '计费核算公式' : 'Billing Formula'}</span>
      <div className="text-right font-mono tabular-nums text-xs text-primary">
        {cost > 0 ? (
          formula ? (
            <div className="flex flex-wrap items-center justify-end gap-1">
              <span>({formula.formulaBase}) × {formula.groupMultiplier}</span>
              {formula.offPeakLabel && (
                <span className="text-brand-active font-medium">
                  {' '}× {formula.offPeakLabel}
                </span>
              )}
              <span className="font-semibold text-primary"> = ¥{formula.formattedCost}</span>
            </div>
          ) : (
            <span className="font-sans text-secondary">
              {isZh
                ? '该记录没有历史费率快照，以已入账金额为准。'
                : 'No historical rate snapshot is available. The recorded charge is authoritative.'}
            </span>
          )
        ) : (
          <span className="text-secondary font-sans">
            {isZh ? '本次请求未产生扣费' : 'No charge recorded for this request'}
          </span>
        )}
      </div>
    </div>
  );
}

export default function LogDetailMetadata({
  log,
  isZh,
  onCopyValue,
  onFilterBySession,
  onOpenTrace,
  onClose,
}) {
  const tokens = computeTokenBreakdown(log);
  const formula = log.cost > 0 ? buildBillingFormula(log, isZh) : null;

  return (
    <>
      <ThinkingStatus observation={log?.thinking} lang={isZh ? 'zh' : 'en'} />
      {log?.thinking?.upstream_model && (
        <p className="text-xs font-mono break-all text-secondary">
          {isZh ? '思考参数对应上游：' : 'Thinking upstream: '}
          {log.thinking.upstream_model}
        </p>
      )}
      <div className="rounded-xl border border-light divide-y divide-light overflow-hidden text-xs">
        <CorrelationIdRows
          log={log}
          isZh={isZh}
          onCopyValue={onCopyValue}
          onFilterBySession={onFilterBySession}
          onOpenTrace={onOpenTrace}
          onClose={onClose}
        />
        <div className="p-3.5 flex justify-between">
          <span className="text-secondary font-medium">{isZh ? '应用 / 团队' : 'App / Tenant'}</span>
          <span className="font-medium text-primary">{log.tenant_id || 'anonymous'}</span>
        </div>
        <div className="p-3.5 flex justify-between">
          <span className="text-secondary font-medium">{isZh ? 'API 密钥' : 'API Key'}</span>
          <span className="font-mono text-primary">{log.api_key || (isZh ? '无' : 'None')}</span>
        </div>
        <TokenBreakdownRow tokens={tokens} usageSource={log.usage_source} isZh={isZh} />
        <BilledCostRow log={log} isZh={isZh} />
        <BillingFormulaRow cost={log.cost} formula={formula} isZh={isZh} />
        <div className="p-3.5 flex justify-between">
          <span className="text-secondary font-medium">{isZh ? '客户端 IP' : 'Client IP'}</span>
          <span className="font-mono text-secondary">{log.ip || '-'}</span>
        </div>
      </div>
    </>
  );
}
