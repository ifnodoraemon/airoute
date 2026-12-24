import { RefreshCw, Search } from 'lucide-react';

function RoleFilterButtons({ roleFilter, setRoleFilter, isZh }) {
  const options = [
    ['all', isZh ? '全部' : 'All', 'bg-surface text-brand-active shadow-xs font-semibold'],
    ['admin', isZh ? '管理员' : 'Admins', 'bg-surface text-purple-600 dark:text-purple-400 shadow-xs font-semibold'],
    ['user', isZh ? '普通用户' : 'Users', 'bg-surface text-emerald-600 dark:text-emerald-400 shadow-xs font-semibold'],
  ];
  return (
    <div className="flex items-center space-x-0.5 bg-subtle p-0.5 rounded-lg border border-light text-xs font-medium">
      {options.map(([role, label, activeClass]) => (
        <button
          key={role}
          onClick={() => setRoleFilter(role)}
          className={`px-3 py-1 rounded-md transition cursor-pointer ${
            roleFilter === role ? activeClass : 'text-secondary hover:text-primary'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function UserFilters({
  fetchUsers, isZh, loading, roleFilter, searchFilter, setRoleFilter, setSearchFilter
}) {
  return (
    <div className="ui-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center space-x-3 flex-1 max-w-md">
        <div className="relative w-full">
          <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder={isZh ? '搜索用户名、邮箱、分组名称...' : 'Search username, email, group...'}
            className="ui-field ui-field-sm pl-9 w-full"
          />
        </div>
      </div>

      <div className="flex items-center space-x-2">
        <RoleFilterButtons roleFilter={roleFilter} setRoleFilter={setRoleFilter} isZh={isZh} />

        <button
          onClick={fetchUsers}
          disabled={loading}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '刷新列表' : 'Refresh list'}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-secondary ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}
