import PricingRateTableRow from './PricingRateTableRow';

function PricingRateTableHead({ isAdmin, isZh, filteredPrices, selectedKeys, setSelectedKeys }) {
  return (
    <thead>
      <tr className="border-b border-light text-secondary font-medium bg-[#F0F1F2]/50 dark:bg-[#22252B]/50">
        {isAdmin && (
          <th className="ui-th w-10 text-center">
            <input
              type="checkbox"
              className="rounded border-light text-[#355CFF] focus:ring-[#355CFF]/30 cursor-pointer"
              checked={filteredPrices.length > 0 && selectedKeys.length === filteredPrices.length}
              onChange={(e) => setSelectedKeys(e.target.checked ? filteredPrices.map(p => `${p.group_name || 'default'}::${p.model}`) : [])}
            />
          </th>
        )}
        <th className="ui-th">{isZh ? '模型标识' : 'Model'}</th>
        <th className="ui-th">{isZh ? '适用用户组' : 'Group Tier'}</th>
        <th className="ui-th">{isZh ? '基准输入 (1M)' : 'Prompt (1M)'}</th>
        <th className="ui-th">{isZh ? '基准输出 (1M)' : 'Completion (1M)'}</th>
        <th className="ui-th">{isZh ? '缓存命中 (1M)' : 'Cache Hit (1M)'}</th>
        <th className="ui-th">{isZh ? '分时优惠时段' : 'Off-Peak Windows'}</th>
        <th className="ui-th">{isZh ? '当前生效费率' : 'Live Rate'}</th>
        {isAdmin && <th className="ui-th text-right">{isZh ? '操作' : 'Actions'}</th>}
      </tr>
    </thead>
  );
}

export default function PricingRateTable(props) {
  const { filteredPrices, isAdmin, isZh, selectedKeys, setSelectedKeys } = props;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <PricingRateTableHead isAdmin={isAdmin} isZh={isZh} filteredPrices={filteredPrices} selectedKeys={selectedKeys} setSelectedKeys={setSelectedKeys} />
        <tbody className="divide-y divide-light/60 text-primary">
          {filteredPrices.map((p) => (
            <PricingRateTableRow key={`${p.group_name || 'default'}::${p.model}`} {...props} p={p} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
