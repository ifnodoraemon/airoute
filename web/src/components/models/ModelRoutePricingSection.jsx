import { DollarSign, Shield } from 'lucide-react';

export default function ModelRoutePricingSection({
  modelName,
  allModels,
  fallbackModel,
  onFallbackChange,
  promptPrice,
  onPromptPriceChange,
  completionPrice,
  onCompletionPriceChange,
  cacheReadPrice,
  onCacheReadPriceChange,
  fixedPrice,
  onFixedPriceChange,
  offPeakEnabled,
  onOffPeakChange,
  isZh,
}) {
  return (
    <div className="border-t border-light pt-3 space-y-3">
      <div>
        <label className="font-semibold text-primary flex items-center space-x-1.5 mb-1">
          <Shield className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '容灾降级' : 'Disaster Recovery / Fallback'}</span>
        </label>
        <select
          value={fallbackModel}
          onChange={(e) => onFallbackChange(e.target.value)}
          className="w-full bg-subtle border border-light rounded-xl px-3 py-1.5 text-xs font-mono text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand cursor-pointer"
        >
          <option value="">{isZh ? '-- 无 (直接返回错误) --' : '-- None (Fail Fast on Error) --'}</option>
          {allModels
            .filter((m) => m !== modelName)
            .map((m) => (
              <option key={m} value={m}>
                {isZh ? `降级至: ${m}` : `Fallback to: ${m}`}
              </option>
            ))}
        </select>
      </div>

      <div>
        <label className="font-semibold text-primary flex items-center space-x-1.5 mb-1.5">
          <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{isZh ? '计费单价 (元/1M Tokens)' : 'Pricing Unit (CNY/1M Tokens)'}</span>
        </label>
        <div className="grid grid-cols-4 gap-2">
          <div>
            <span className="block ui-meta mb-0.5">{isZh ? '输入' : 'Prompt'}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={promptPrice}
              onChange={(e) => onPromptPriceChange(e.target.value)}
              placeholder="2.00"
              className="w-full bg-subtle border border-light rounded-xl px-2.5 py-1.5 font-mono tabular-nums text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
            />
          </div>
          <div>
            <span className="block ui-meta mb-0.5">{isZh ? '输出' : 'Completion'}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={completionPrice}
              onChange={(e) => onCompletionPriceChange(e.target.value)}
              placeholder="8.00"
              className="w-full bg-subtle border border-light rounded-xl px-2.5 py-1.5 font-mono tabular-nums text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
            />
          </div>
          <div>
            <span className="block text-xs text-emerald-700 dark:text-emerald-400 mb-0.5">
              {isZh ? '缓存读取' : 'Cache Read'}
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={cacheReadPrice}
              onChange={(e) => onCacheReadPriceChange(e.target.value)}
              placeholder="0.20"
              className="w-full bg-subtle border border-emerald-300 dark:border-emerald-800 rounded-xl px-2.5 py-1.5 font-mono tabular-nums text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div>
            <span
              className="block text-xs text-amber-700 dark:text-amber-400 mb-0.5"
              title={isZh ? '图片/视频/语音等按次计费模型的单次固定价格' : 'Per-request price for image/video/audio models'}
            >
              {isZh ? '按次固定价' : 'Fixed/Req'}
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={fixedPrice}
              onChange={(e) => onFixedPriceChange(e.target.value)}
              placeholder="0.00"
              className="w-full bg-subtle border border-amber-300 dark:border-amber-800 rounded-xl px-2.5 py-1.5 font-mono tabular-nums text-xs text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
        </div>

        <div className="mt-2.5 p-3 bg-subtle/60 border border-light rounded-xl flex items-center justify-between">
          <div>
            <span className="block text-xs font-semibold text-primary">
              {isZh ? '分时优惠' : 'Time-of-Use Off-Peak Discount'}
            </span>
            <span className="block ui-meta">
              {isZh ? '开启后享受优惠费率，可在「模型定价」自定义任意时间段' : 'Enjoy discounted rates during off-peak hours'}
            </span>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={offPeakEnabled}
              onChange={(e) => onOffPeakChange(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-subtle border border-light peer-focus-visible:ring-2 peer-focus-visible:ring-brand/35 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface after:border-light after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand peer-checked:border-brand" />
          </label>
        </div>
      </div>
    </div>
  );
}
