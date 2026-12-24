function QuickSelectModels({ candidateModels, formData, handleSelectModelCandidate, isZh }) {
  return (
    <div className="mt-2.5 space-y-1.5">
      <div className="text-[11px] text-secondary font-medium flex items-center justify-between">
        <span>{isZh ? '快捷选择模型 (点击自动适配建议费率):' : 'Quick Select (auto-prefill rate):'}</span>
        {candidateModels.some(c => c.isUnpriced) && (
          <span className="text-amber-600 dark:text-amber-400 text-[10px] flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block animate-pulse" />
            {isZh ? '含未配费率模型' : 'Unpriced available'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
        {candidateModels.map(({ model: m, isUnpriced }) => (
          <button
            key={m}
            type="button"
            onClick={() => handleSelectModelCandidate(m)}
            className={`px-2 py-1 rounded-lg text-xs font-mono border transition cursor-pointer flex items-center space-x-1.5 ${
              formData.model === m
                ? 'bg-brand-selected text-brand-active border-[#355CFF]/30 font-semibold shadow-xs'
                : isUnpriced
                ? 'bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80 hover:border-amber-400'
                : 'bg-subtle text-secondary border-light hover:border-[#355CFF]/40'
            }`}
            title={isUnpriced ? (isZh ? '当前组尚未配置该模型专属费率' : 'Unpriced in this group') : (isZh ? '点击自动填入并预设费率' : 'Click to select and prefill rate')}
          >
            <span>{m}</span>
            {isUnpriced && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block shrink-0" title={isZh ? '待配置专属费率' : 'Unpriced'} />}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PricingModelField({
  candidateModels, editingPrice, formData, handleSelectModelCandidate, isZh, setFormData, unpricedModels,
}) {
  return (
    <div>
      <label className="block text-primary font-medium mb-1">
        {isZh ? '模型名称 (Model)' : 'Model ID'} <span className="text-rose-500">*</span>
      </label>
      <input
        type="text" required disabled={!!editingPrice} list="unpriced-models-datalist"
        placeholder={isZh ? '如 deepseek-chat 或点击下方一键选择' : 'e.g. deepseek-chat or select below'}
        value={formData.model}
        onChange={(e) => setFormData({ ...formData, model: e.target.value })}
        className="w-full ui-field font-mono text-xs disabled:opacity-60"
      />
      <datalist id="unpriced-models-datalist">
        {unpricedModels.map(m => <option key={m} value={m} />)}
      </datalist>
      {!editingPrice && candidateModels.length > 0 && (
        <QuickSelectModels candidateModels={candidateModels} formData={formData} handleSelectModelCandidate={handleSelectModelCandidate} isZh={isZh} />
      )}
    </div>
  );
}

export function PricingGroupField({ availableGroups, editingPrice, formData, getGroupBadge, isZh, setFormData }) {
  return (
    <div>
      <label className="block text-primary font-medium mb-1">
        {isZh ? '定价范围与分组 (Scope)' : 'Pricing Scope'} <span className="text-rose-500">*</span>
      </label>
      <div className="ui-meta mb-1.5 text-secondary">
        {isZh
          ? '推荐保留为 [默认对外售价 (default)]。所有业务分组（如 VIP 8折、企业组 1.5倍）自动按倍率继承此单价；仅当此模型在某分组需特殊单独议价覆盖时才选择特定组。'
          : 'Recommended: Default (default). All groups automatically inherit via their multiplier.'}
      </div>
      {editingPrice ? (
        <div className="flex items-center space-x-2 py-1">
          <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${getGroupBadge(formData.group_name).className}`}>
            {getGroupBadge(formData.group_name).label} ({formData.group_name})
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {availableGroups.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setFormData({ ...formData, group_name: g })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  formData.group_name === g
                    ? 'bg-brand text-white border-[#355CFF] font-semibold shadow-xs'
                    : 'bg-surface hover:bg-subtle border-light text-primary'
                }`}
              >
                {g === 'default'
                  ? (isZh ? '默认组 (default)' : 'Default (default)')
                  : g === 'vip'
                    ? (isZh ? 'VIP组 (vip)' : 'VIP (vip)')
                    : g === 'enterprise'
                      ? (isZh ? '企业组 (enterprise)' : 'Enterprise (enterprise)')
                      : `${g} ${isZh ? '组' : 'Tier'}`}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder={isZh ? '或输入自定义用户组标识 (如 partner / test 等)' : 'Or input custom group identifier (e.g. partner / test)'}
            value={formData.group_name}
            onChange={(e) => setFormData({ ...formData, group_name: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
            className="w-full ui-field font-mono text-xs"
          />
        </div>
      )}
    </div>
  );
}

export function PricingBaseRatesFields({ formData, isZh, setFormData }) {
  return (
    <div className="p-4 rounded-xl bg-subtle/60 border border-light space-y-3">
      <span className="font-semibold text-primary block text-xs">
        {isZh ? '基准单价 (每 1,000,000 Tokens)' : 'Base Price (per 1,000,000 Tokens)'}
      </span>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-secondary font-medium mb-1">
            {isZh ? '输入单价 (¥)' : 'Prompt Price (¥)'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={formData.prompt_price}
            onChange={(e) => {
              const val = parseFloat(e.target.value) || 0;
              setFormData({
                ...formData,
                prompt_price: e.target.value,
                cache_read_price: (val * 0.1).toFixed(2),
              });
            }}
            className="w-full ui-field font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-secondary font-medium mb-1">
            {isZh ? '输出单价 (¥)' : 'Completion Price (¥)'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={formData.completion_price}
            onChange={(e) => setFormData({ ...formData, completion_price: e.target.value })}
            className="w-full ui-field font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-emerald-700 dark:text-emerald-400 font-medium mb-1">
            {isZh ? '缓存命中 (¥)' : 'Cache Hit (¥)'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={formData.cache_read_price}
            onChange={(e) => setFormData({ ...formData, cache_read_price: e.target.value })}
            className="w-full ui-field font-mono text-xs border-emerald-300 dark:border-emerald-800"
          />
        </div>
      </div>
    </div>
  );
}
