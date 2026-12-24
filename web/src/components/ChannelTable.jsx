import { SortableTh } from './TableControls';
import { ChannelTableEmptyRow, ChannelTableRow } from './ChannelTableRow';

function ChannelTableHeader({
  allVisibleSelected, columnByKey, isVisible, isZh, setSelectedChannelIds, sort, toggleSort, visibleIds,
}) {
  const handleSelectAll = (e) => {
    // Operates on what is currently filtered + sorted, so the
    // header checkbox always describes the rows the user sees.
    if (e.target.checked) {
      setSelectedChannelIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    } else {
      setSelectedChannelIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    }
  };
  return (
    <thead>
      <tr className="border-b border-light bg-subtle/60">
        <th scope="col" className="ui-th w-10 px-2 text-center sm:px-4">
          <input
            type="checkbox"
            className="rounded border-light text-brand-active focus:ring-brand cursor-pointer"
            aria-label={isZh ? '全选当前列表' : 'Select all visible channels'}
            checked={allVisibleSelected}
            onChange={handleSelectAll}
          />
        </th>
        {isVisible('name') && <SortableTh column={columnByKey.name} sort={sort} onSort={toggleSort} className="min-w-[120px]" />}
        {isVisible('type') && <SortableTh column={columnByKey.type} sort={sort} onSort={toggleSort} className="hidden sm:table-cell" />}
        {isVisible('base_url') && <SortableTh column={columnByKey.base_url} sort={sort} onSort={toggleSort} className="hidden lg:table-cell" />}
        {isVisible('protocols') && <SortableTh column={columnByKey.protocols} sort={sort} onSort={toggleSort} className="hidden xl:table-cell" />}
        {isVisible('models') && <SortableTh column={columnByKey.models} sort={sort} onSort={toggleSort} className="hidden md:table-cell" />}
        {isVisible('priority') && <SortableTh column={columnByKey.priority} sort={sort} onSort={toggleSort} className="hidden sm:table-cell" />}
        {isVisible('weight') && <SortableTh column={columnByKey.weight} sort={sort} onSort={toggleSort} className="hidden sm:table-cell" />}
        {isVisible('enabled') && <SortableTh column={columnByKey.enabled} sort={sort} onSort={toggleSort} />}
        {isVisible('health') && <SortableTh column={columnByKey.health} sort={sort} onSort={toggleSort} />}
        {isVisible('latency') && <SortableTh column={columnByKey.latency} sort={sort} onSort={toggleSort} />}
        <th scope="col" className="ui-th text-right">{isZh ? '操作' : 'Actions'}</th>
      </tr>
    </thead>
  );
}

export default function ChannelTable({
  HEALTH_META, allVisibleSelected, channelLatencies, columnByKey, copyToClipboard, getChannelHealth,
  handleDeleteChannel, handleEditChannel, handleTestChannel, hasActiveFilters, isVisible, isZh,
  onNavigateToProcurement, resetFilters, selectedChannelIds, setSelectedChannelIds, sort, testingId,
  toggleSingleStatus, toggleSort, visibleChannels, visibleColumnCount, visibleIds,
}) {
  return (
    <div className="ui-card overflow-hidden">
      <div className="overflow-x-auto w-full">
        <table className="w-full text-left border-collapse min-w-[380px]">
          <ChannelTableHeader {...{
            allVisibleSelected, columnByKey, isVisible, isZh, setSelectedChannelIds, sort, toggleSort, visibleIds,
          }} />
          <tbody className="divide-y divide-light/60 text-xs">
            {visibleChannels.map((ch) => (
              <ChannelTableRow
                key={ch.id}
                {...{
                  ch, HEALTH_META, channelLatencies, copyToClipboard, getChannelHealth, handleDeleteChannel,
                  handleEditChannel, handleTestChannel, isVisible, isZh, onNavigateToProcurement,
                  selectedChannelIds, setSelectedChannelIds, testingId, toggleSingleStatus,
                }}
              />
            ))}
            {visibleChannels.length === 0 && (
              <ChannelTableEmptyRow {...{ hasActiveFilters, isZh, resetFilters, visibleColumnCount }} />
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
