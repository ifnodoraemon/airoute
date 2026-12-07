import { Layers, Percent, Coins } from 'lucide-react';

export default function PricingNavigation({
  isAdmin, isZh, localGroupMultipliers, prices, pricingSubTab, setPricingSubTab
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-light pb-2">
      <button
        type="button"
        onClick={() => setPricingSubTab('models')}
        className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
          pricingSubTab === 'models'
            ? 'bg-brand text-white shadow-xs'
            : 'bg-surface border border-light text-secondary hover:text-primary'
        }`}
      >
        <Layers className="w-4 h-4" />
        <span>{isZh ? '对外售价' : 'Customer prices'}</span>
        <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${pricingSubTab === 'models' ? 'bg-white/20 text-white' : 'bg-subtle text-secondary'}`}>
          {prices.length}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setPricingSubTab('groups')}
        className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
          pricingSubTab === 'groups'
            ? 'bg-brand text-white shadow-xs'
            : 'bg-surface border border-light text-secondary hover:text-primary'
        }`}
      >
        <Percent className="w-4 h-4" />
        <span>{isZh ? '客户分组' : 'Group Discount Tiers'}</span>
        <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${pricingSubTab === 'groups' ? 'bg-white/20 text-white' : 'bg-subtle text-secondary'}`}>
          {Object.keys(localGroupMultipliers).length}
        </span>
      </button>

      {/* Supplier prices sit next to our selling prices: the two lists are
          stored separately, so this tab only pairs them and shows the spread. */}
      {isAdmin && <button
        type="button"
        onClick={() => setPricingSubTab('suppliers')}
        className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
          pricingSubTab === 'suppliers'
            ? 'bg-brand text-white shadow-xs'
            : 'bg-surface border border-light text-secondary hover:text-primary'
        }`}
      >
        <Coins className="w-4 h-4" />
        <span>{isZh ? '渠道采购报价' : 'Supplier Prices'}</span>
      </button>}
    </div>
  );
}
