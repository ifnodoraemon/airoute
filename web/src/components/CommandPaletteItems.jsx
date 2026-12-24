import { paletteNavigation } from '../lib/consoleNavigation';
import { CornerDownLeft, ExternalLink, Globe, LogOut, Plus, Search, Server, Sparkles, X, Zap } from 'lucide-react';

export function buildCommandPaletteItems({
  isZh, isAdmin, models, onClose, setCurrentTab, setViewMode, onOpenNewKey, onOpenNewChannel,
  toggleLang, onLogout, onSelectModel, showToast,
}) {
  const catNav = isZh ? '页面导航' : 'Navigation';
  const catAction = isZh ? '快捷操作' : 'Actions';
  const catModels = isZh ? '挂载模型' : 'Models';

  const navItems = paletteNavigation(isZh, isAdmin, catNav, (tab) => {
    setCurrentTab(tab);
    setViewMode('console');
    onClose();
  });
  const quickActionItems = [
    { id: 'act-new-key', category: catAction, label: isZh ? '新建 API 访问密钥' : 'Create API Key', icon: Plus, action: () => { onClose(); setCurrentTab('keys'); onOpenNewKey && onOpenNewKey(); } },
    ...(isAdmin ? [
      { id: 'act-new-channel', category: catAction, label: isZh ? '接入新上游模型服务商' : 'Connect Upstream Provider', icon: Server, action: () => { onClose(); setCurrentTab('channels'); onOpenNewChannel && onOpenNewChannel(); } },
    ] : []),
    { id: 'act-status', category: catAction, label: isZh ? '查看公开服务健康状态页' : 'Public Status Page', icon: Zap, action: () => { setViewMode('status'); onClose(); } },
    { id: 'act-docs', category: catAction, label: isZh ? '打开交互式开发文档' : 'Interactive API Docs', icon: ExternalLink, action: () => { setCurrentTab('docs'); setViewMode('console'); onClose(); } },
    { id: 'act-lang', category: catAction, label: isZh ? '切换界面语言 (当前: 简体中文)' : 'Switch Interface Language (Current: English)', icon: Globe, action: () => { toggleLang && toggleLang(); onClose(); } },
    { id: 'act-logout', category: catAction, label: isZh ? '安全退出当前登录账号' : 'Log Out Current Account', icon: LogOut, action: () => { onClose(); onLogout && onLogout(); } },
  ];
  const modelItems = (models || []).map((m, idx) => ({
    id: `model-${idx}-${m}`,
    category: catModels,
    label: m,
    icon: Sparkles,
    action: () => {
      onSelectModel?.(m);
      setCurrentTab('playground');
      setViewMode('console');
      onClose();
      if (showToast) showToast(isZh ? `已快速定位模型: ${m}` : `Selected model: ${m}`, 'info');
    },
  }));
  return [...navItems, ...quickActionItems, ...modelItems];
}

export function filterCommandPaletteItems(allItems, query, isZh, onClose, onOpenCopilotWithQuery) {
  const trimmed = query.trim();
  if (!trimmed) return allItems;
  const lowered = trimmed.toLowerCase();
  const rawFiltered = allItems.filter(item =>
    item.label.toLowerCase().includes(lowered) || item.category.toLowerCase().includes(lowered)
  );
  const aiCopilotItem = {
    id: 'ai-copilot-query',
    category: isZh ? 'AI 智能副驾驶' : 'AI Copilot',
    label: isZh ? `询问 AI 副驾驶: "${trimmed}"` : `Ask AI Copilot: "${trimmed}"`,
    icon: Sparkles,
    isAi: true,
    action: () => {
      onClose();
      if (onOpenCopilotWithQuery) onOpenCopilotWithQuery(trimmed);
    },
  };
  return [aiCopilotItem, ...rawFiltered];
}

export function CommandPaletteSearchBar({ inputRef, isZh, query, setQuery }) {
  return (
    <div className="flex items-center px-4 py-3.5 border-b border-light relative">
      <Search className="w-4 h-4 text-secondary mr-3 shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={isZh ? '搜索功能模块、操作指令或模型 (支持 ↑ ↓ 导航)...' : 'Search modules, commands, or models (↑ ↓ to navigate)...'}
        className="w-full text-sm bg-transparent text-primary placeholder-secondary/70 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery('')}
          aria-label={isZh ? '清空搜索' : 'Clear search'}
          className="ui-icon-btn mr-2"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-medium text-secondary bg-subtle border border-light rounded-md">
        ESC
      </kbd>
    </div>
  );
}

function CommandPaletteRow({ item, isSelected, onHover }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      data-selected={isSelected ? 'true' : undefined}
      onClick={item.action}
      onMouseEnter={onHover}
      className={`w-full text-left flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition-colors border ${
        isSelected
          ? 'bg-brand-selected text-brand-active font-semibold border-brand/25'
          : 'text-primary border-transparent hover:bg-subtle'
      }`}
    >
      <div className="flex items-center space-x-3 min-w-0">
        <div
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
            isSelected ? 'bg-brand text-white border-brand shadow-xs' : 'bg-subtle text-secondary border-light'
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
        </div>
        <span className="truncate">{item.label}</span>
      </div>
      <div className="flex items-center space-x-2 shrink-0 ml-2">
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md text-secondary bg-subtle">
          {item.category}
        </span>
        {isSelected && <CornerDownLeft className="w-3.5 h-3.5 text-brand-active" />}
      </div>
    </button>
  );
}

export function CommandPaletteResults({
  filteredItems, isZh, listRef, onClose, onOpenCopilotWithQuery, query, selectedIndex, setSelectedIndex,
}) {
  return (
    <div ref={listRef} className="overflow-y-auto p-2 space-y-0.5 flex-1">
      {filteredItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-secondary flex flex-col items-center">
          <p className="mb-3">{isZh ? `未找到与 "${query}" 相关的系统导航` : `No system navigation matching "${query}"`}</p>
          {query && onOpenCopilotWithQuery && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCopilotWithQuery(query.trim());
              }}
              className="ui-btn-primary"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isZh ? `向 AI 智能副驾驶询问: "${query}"` : `Ask AI Copilot: "${query}"`}</span>
            </button>
          )}
        </div>
      ) : (
        filteredItems.map((item, idx) => (
          <CommandPaletteRow
            key={item.id}
            item={item}
            isSelected={idx === selectedIndex}
            onHover={() => setSelectedIndex(idx)}
          />
        ))
      )}
    </div>
  );
}

export function CommandPaletteFooter({ isZh }) {
  return (
    <div className="px-4 py-2.5 bg-subtle/60 border-t border-light text-[11px] text-secondary flex items-center justify-between">
      <div className="flex items-center space-x-3">
        <span>{isZh ? '↑ ↓ 移动光标' : '↑ ↓ Navigate'}</span>
        <span>{isZh ? '↵ 确认跳转' : '↵ Select'}</span>
        <span>{isZh ? 'ESC 关闭' : 'ESC Close'}</span>
      </div>
      <span className="font-mono">{isZh ? 'Airoute · 快捷控制中心' : 'Airoute · Command Center'}</span>
    </div>
  );
}
