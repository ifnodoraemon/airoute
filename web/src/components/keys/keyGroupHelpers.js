// Low-priority columns are dropped at narrow widths so that name, status and
// actions stay reachable on a phone-width viewport without horizontal hunting.
export const COLUMN_CLASS = {
  token: 'hidden md:table-cell',
  group: 'hidden md:table-cell',
  usage: 'hidden sm:table-cell',
  budget: 'hidden sm:table-cell',
  models: 'hidden lg:table-cell',
  rpm: 'hidden md:table-cell',
};

function defaultGroupMultiplier(group, groupMultipliers) {
  return groupMultipliers?.[group] ?? (group === 'vip' ? 0.8 : group === 'enterprise' ? 1.5 : 1.0);
}

export function getGroupBadge(group, groupMultipliers, isZh) {
  const g = (group || 'default').toLowerCase();
  const mult = defaultGroupMultiplier(g, groupMultipliers);
  if (g === 'vip') {
    return {
      label: isZh ? `VIP 组 · ${mult}x` : `VIP · ${mult}x`,
      className:
        'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    };
  }
  if (g === 'enterprise') {
    return {
      label: isZh ? `企业组 · ${mult}x` : `Enterprise · ${mult}x`,
      className: 'bg-brand-selected text-brand-active border-brand/25',
    };
  }
  if (g === 'default') {
    return {
      label: isZh ? '默认组 · 1.0x' : 'Default · 1.0x',
      className: 'bg-subtle text-primary border-light',
    };
  }
  return {
    label: isZh ? `${group} 组 · ${mult}x` : `${group} · ${mult}x`,
    className:
      'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/60',
  };
}

export function getGroupOptions(
  currentKeyGroup,
  { isAdmin, pricingGroups, groupMultipliers, userGuaranteedGroup, isZh }
) {
  if (isAdmin) {
    const set = new Set(['default']);
    (pricingGroups || []).forEach((g) => set.add(g));
    if (currentKeyGroup) set.add(currentKeyGroup);
    return Array.from(set).map((g) => {
      const mult = defaultGroupMultiplier(g, groupMultipliers);
      const label =
        g === 'default'
          ? isZh ? '默认组 (default · 1.0x 基准)' : 'Default (1.0x)'
          : g === 'vip'
            ? isZh ? `VIP 组 (vip · ${mult}x 8折)` : `VIP (${mult}x)`
            : g === 'enterprise'
              ? isZh ? `企业组 (enterprise · ${mult}x)` : `Enterprise (${mult}x)`
              : isZh ? `${g} 组 (${mult}x)` : `${g} Group (${mult}x)`;
      return { id: g, label };
    });
  }
  if (userGuaranteedGroup) {
    const set = new Set(['default', userGuaranteedGroup]);
    if (currentKeyGroup) set.add(currentKeyGroup);
    return Array.from(set).map((g) => ({
      id: g,
      label:
        g === 'default'
          ? isZh ? '默认标准组 (default)' : 'Standard Default (default)'
          : isZh ? `${g} 组 (账号专属)` : `${g} Group (Dedicated)`,
    }));
  }
  const hasCustom = currentKeyGroup && currentKeyGroup !== 'default';
  return [
    {
      id: currentKeyGroup || 'default',
      label: hasCustom
        ? isZh ? `${currentKeyGroup} 组` : `${currentKeyGroup} Group`
        : isZh ? '默认组' : 'Default Group',
    },
  ];
}
