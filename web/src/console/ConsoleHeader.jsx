import { memo } from 'react';
import { consoleTabTitle } from '../lib/consoleNavigation';
import { useConsoleChromeContext } from './ConsoleContext';
import { Search, Globe, LogOut, User, Sun, Moon, Menu, Megaphone, Sparkles } from 'lucide-react';
import { navGroupForTab, navGroupLabel } from '../lib/navGroups';

import NotificationBell from '../components/NotificationBell';

function HeaderBreadcrumb({ mobileMenuOpen, setMobileMenuOpen, groupLabel, currentTab, t, isZh, isAdmin }) {
  return (
    <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1">
      <button
        type="button"
        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        className="md:hidden ui-icon-btn p-2"
        aria-label={isZh ? '打开导航栏' : 'Toggle navigation menu'}
        title={isZh ? '打开导航栏' : 'Toggle navigation menu'}
      >
        <Menu className="w-5 h-5" />
      </button>

      <div className="flex items-center sm:space-x-2 text-xs min-w-0">
        <span className="hidden xl:inline text-secondary font-normal whitespace-nowrap">
          {groupLabel}
        </span>
        <span className="hidden xl:inline text-light">/</span>
        <span className="font-semibold text-primary truncate whitespace-nowrap">
          {consoleTabTitle(currentTab, t, isZh, isAdmin)}
        </span>
      </div>
    </div>
  );
}

function HeaderSearchButtons({ setShowCommandPalette, isZh }) {
  const title = isZh ? '全局快捷检索与指令面板 (⌘K)' : 'Command Palette (⌘K)';
  return (
    <>
      <button
        type="button"
        onClick={() => setShowCommandPalette(true)}
        className="xl:hidden ui-btn-secondary p-2"
        aria-label={isZh ? '快速搜索' : 'Quick Search'}
        title={title}
      >
        <Search className="w-3.5 h-3.5 text-secondary" />
      </button>

      <button
        type="button"
        onClick={() => setShowCommandPalette(true)}
        className="hidden xl:flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-surface hover:bg-subtle border border-light text-xs text-secondary hover:text-primary transition-colors cursor-pointer shadow-[0_1px_2px_rgba(16,24,40,0.03)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={title}
      >
        <Search className="w-3.5 h-3.5 text-secondary" />
        <span>{isZh ? '快速搜索...' : 'Search...'}</span>
        <kbd className="text-[10px] bg-subtle border border-light rounded px-1.5 py-0.5 font-mono text-secondary">
          ⌘K
        </kbd>
      </button>
    </>
  );
}

function HeaderUtilityControls({
  theme, toggleTheme, lang, toggleLang, t, isZh, notificationCounts, showAiCopilot, setShowAiCopilot,
  setNotificationKind, setCurrentTab, isAdmin, setEditingAnnouncementId, setShowAnnouncementModal,
}) {
  const themeLabel = theme === 'dark'
    ? (isZh ? '切换为浅色模式' : 'Switch to Light Mode')
    : (isZh ? '切换为深色模式' : 'Switch to Dark Mode');
  const copilotLabel = isZh ? 'AI 智能副驾驶 (⌘J)' : 'AI Copilot (⌘J)';
  return (
    <>
      <button
        type="button"
        onClick={() => setShowAiCopilot && setShowAiCopilot((prev) => !prev)}
        aria-pressed={!!showAiCopilot}
        aria-label={copilotLabel}
        title={copilotLabel}
        className={`ui-btn-secondary ui-btn-sm ${showAiCopilot ? 'border-brand/35 bg-brand-selected text-brand-active' : ''}`}
      >
        <Sparkles className="w-3.5 h-3.5 text-brand-active" />
        <span className="hidden sm:inline">{isZh ? '副驾驶' : 'Copilot'}</span>
        <kbd className="hidden lg:inline-flex items-center px-1 py-0.5 text-[10px] font-mono bg-subtle border border-light rounded text-secondary">⌘J</kbd>
      </button>
      <button type="button" onClick={toggleTheme} className="ui-btn-secondary p-2" aria-label={themeLabel} title={themeLabel}>
        {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-secondary" />}
      </button>
      <button
        type="button" onClick={toggleLang} className="ui-btn-secondary ui-btn-sm"
        aria-label={lang === 'zh' ? 'Switch to English' : '切换为简体中文'}
        title={lang === 'zh' ? 'Switch to English' : '切换为简体中文'}
      >
        <Globe className="w-3.5 h-3.5 text-secondary" />
        <span className="hidden sm:inline">{t.langToggle}</span>
      </button>
      <NotificationBell
        counts={notificationCounts} lang={lang}
        onClick={() => {
          setNotificationKind(notificationCounts?.message_unread_count > 0 ? 'message' : 'announcement');
          setCurrentTab('notifications');
        }}
      />
      {isAdmin && (
        <button
          type="button"
          onClick={() => { setEditingAnnouncementId(null); setShowAnnouncementModal(true); }}
          className="hidden sm:inline-flex ui-btn-secondary p-2"
          aria-label={isZh ? '发布全站公告' : 'Publish announcement'}
          title={isZh ? '发布全站公告' : 'Publish announcement'}
        >
          <Megaphone className="w-3.5 h-3.5 text-brand-active" />
        </button>
      )}
    </>
  );
}

function HeaderAccountControls({ adminUser, isZh, setAccountModalTab, setShowAccountModal, handleLogout }) {
  return (
    <div className="flex items-center space-x-1.5 pl-2 border-l border-light">
      <button
        type="button"
        onClick={() => { setAccountModalTab('profile'); setShowAccountModal(true); }}
        className="ui-btn-secondary ui-btn-sm"
        title={isZh ? '账号设置' : 'Account Settings'}
      >
        <User className="w-3.5 h-3.5 text-secondary" />
        <span className="hidden sm:inline max-w-28 truncate">{adminUser?.username || 'admin'}</span>
      </button>

      <button
        type="button"
        onClick={handleLogout}
        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-secondary hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/35"
        aria-label={isZh ? '退出登录' : 'Logout'}
        title={isZh ? '退出登录' : 'Logout'}
      >
        <LogOut className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function ConsoleHeader() {
  const {
    adminUser, currentTab, handleLogout, isZh, lang, mobileMenuOpen, notificationCounts, setAccountModalTab,
    setCurrentTab, setEditingAnnouncementId, setMobileMenuOpen, setNotificationKind, setShowAccountModal,
    setShowAiCopilot, setShowAnnouncementModal, setShowCommandPalette, showAiCopilot, t, theme, toggleLang,
    toggleTheme,
  } = useConsoleChromeContext();
  const isAdmin = adminUser?.role === 'admin';
  const groupLabel = navGroupLabel(navGroupForTab(currentTab, isAdmin), isZh) || (isZh ? '文档' : 'Docs');
  return (
    <header className="h-16 bg-page/85 backdrop-blur-xl border-b border-light flex items-center justify-between px-4 sm:px-6 lg:px-8 xl:px-10 sticky top-0 z-20">
      <HeaderBreadcrumb
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        groupLabel={groupLabel}
        currentTab={currentTab}
        t={t}
        isZh={isZh}
        isAdmin={isAdmin}
      />

      <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        <HeaderSearchButtons setShowCommandPalette={setShowCommandPalette} isZh={isZh} />
        <HeaderUtilityControls
          theme={theme}
          toggleTheme={toggleTheme}
          lang={lang}
          toggleLang={toggleLang}
          t={t}
          isZh={isZh}
          notificationCounts={notificationCounts}
          showAiCopilot={showAiCopilot}
          setShowAiCopilot={setShowAiCopilot}
          setNotificationKind={setNotificationKind}
          setCurrentTab={setCurrentTab}
          isAdmin={isAdmin}
          setEditingAnnouncementId={setEditingAnnouncementId}
          setShowAnnouncementModal={setShowAnnouncementModal}
        />
        <HeaderAccountControls
          adminUser={adminUser}
          isZh={isZh}
          setAccountModalTab={setAccountModalTab}
          setShowAccountModal={setShowAccountModal}
          handleLogout={handleLogout}
        />
      </div>
    </header>
  );
}

export default memo(ConsoleHeader);

