import { Copy, Check, Shield, Wallet, Server } from 'lucide-react';

function ProfileDetailsGrid({ adminUser, isAdmin, isZh }) {
  return (
    <div className="grid grid-cols-2 divide-x divide-y divide-light rounded-xl border border-light bg-subtle/40 overflow-hidden">
      <div className="p-3.5">
        <span className="ui-meta block mb-1 font-medium">{isZh ? '登录用户名' : 'Username'}</span>
        <span className="text-sm font-bold text-primary font-mono">{adminUser?.username || '—'}</span>
      </div>
      <div className="p-3.5">
        <span className="ui-meta block mb-1 font-medium">{isZh ? '绑定邮箱' : 'Email'}</span>
        <span className="text-sm font-semibold text-primary truncate block">
          {adminUser?.email || (isZh ? '未绑定' : 'Not set')}
        </span>
      </div>
      <div className="p-3.5">
        <span className="ui-meta block mb-1 font-medium">{isZh ? '角色身份' : 'Role'}</span>
        <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-semibold ${
          isAdmin
            ? 'bg-brand-selected text-brand-active border border-brand/25'
            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
        }`}>
          {isAdmin ? (isZh ? '超级管理员' : 'Administrator') : (isZh ? '普通用户' : 'Regular User')}
        </span>
      </div>
      <div className="p-3.5">
        <span className="ui-meta block mb-1 font-medium">{isZh ? '价格分组' : 'Pricing Tier'}</span>
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-mono">
          {adminUser?.group_name || 'default'}
        </span>
      </div>
    </div>
  );
}

function GatewayBaseUrlSection({ apiBaseUrl, copiedBaseUrl, onCopyBaseUrl, isZh }) {
  return (
    <div className="p-4 rounded-xl bg-subtle/60 border border-light space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-primary flex items-center space-x-1.5">
          <Server className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '网关 API Base URL' : 'Gateway API Base URL'}</span>
        </span>
        <button
          type="button"
          onClick={onCopyBaseUrl}
          className="text-xs text-brand-active hover:underline font-semibold flex items-center space-x-1 rounded px-1 py-0.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        >
          {copiedBaseUrl ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-600 dark:text-emerald-400">{isZh ? '已复制' : 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>{isZh ? '复制地址' : 'Copy URL'}</span>
            </>
          )}
        </button>
      </div>
      <div className="ui-field font-mono break-all select-all">
        {apiBaseUrl}
      </div>
      <p className="ui-meta leading-normal">
        {isZh
          ? '兼容 OpenAI 与 Anthropic 原生规范。复制填入客户端（如 Cursor、Claude Code、NextChat、Cherry Studio）即可直连。'
          : 'Compatible with OpenAI & Anthropic standards. Paste into Cursor, Claude Code, NextChat, Cherry Studio, etc.'}
      </p>
    </div>
  );
}

export default function AccountProfileTab({
  adminUser,
  isAdmin,
  apiBaseUrl,
  copiedBaseUrl,
  onCopyBaseUrl,
  isZh,
}) {
  return (
    <div className="space-y-4">
      <ProfileDetailsGrid adminUser={adminUser} isAdmin={isAdmin} isZh={isZh} />

      <div className="p-3.5 rounded-xl bg-subtle/60 border border-light flex items-start space-x-2.5 text-xs text-secondary">
        <Shield className="w-4 h-4 text-brand-active shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="font-bold text-primary block text-xs">
            {isAdmin
              ? (isZh ? '系统管理员权限 (System Administrator)' : 'System Administrator Privileges')
              : (isZh ? '研发成员权限 (Developer / Member)' : 'Developer / Member Privileges')}
          </span>
          <p className="ui-meta leading-relaxed">
            {isAdmin
              ? (isZh ? '具备全局管控权限：管理上游渠道与秘钥、模型路由拓扑、费率设定、组织成员与安全策略。' : 'Full access to manage upstream channels, keys, routing topology, pricing tiers, members and security policies.')
              : (isZh ? '具备安全自服务权限：专属 API 密钥创建与限额管控、调用审计流水与在线调试。' : 'Self-service access to create API keys, set quotas, inspect audit logs, and test in playground.')}
          </p>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-subtle border border-light text-primary flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-secondary block">{isZh ? '账户可用额度' : 'Available Balance'}</span>
            <span className="text-lg font-bold tracking-tight text-primary font-mono tabular-nums">
              {isAdmin ? (isZh ? '无限额度' : 'Unlimited') : `¥ ${Number(adminUser?.balance || 0).toFixed(2)}`}
            </span>
          </div>
        </div>
        {isAdmin && (
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-brand-selected text-brand-active border border-brand/20 font-medium">
            {isZh ? '管理员豁免计费' : 'Admin Exemption'}
          </span>
        )}
      </div>

      <GatewayBaseUrlSection
        apiBaseUrl={apiBaseUrl}
        copiedBaseUrl={copiedBaseUrl}
        onCopyBaseUrl={onCopyBaseUrl}
        isZh={isZh}
      />
    </div>
  );
}
