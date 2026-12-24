import { Suspense } from 'react';
import { ShieldAlert, AlertCircle, Lock } from 'lucide-react';
import { QuickStartModal, LogDetailModal, CurlExportModal, AuthPage, ViewLoader } from './consoleComponents';
import Toast from '../components/Toast';
import { I18nContext } from '../i18n';
import { inferClientModality } from '../lib/modelModality';
import { correlationFilterLabel, normalizeCorrelationField } from '../lib/logsQueryParams';

export function ConsoleAuthView({ ctx }) {
  const {
    authTab, dismissToast, isZh, lang, resetWorkspaceState, setLang, setViewMode,
    showToast, signIn, t, theme, toast, toggleLang, toggleTheme,
  } = ctx;
  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, t }}>
      <div className="min-h-screen bg-page text-primary font-sans selection:bg-brand selection:text-white">
        <Toast toast={toast} onClose={dismissToast} />
        <Suspense fallback={<ViewLoader lang={lang} />}>
          <AuthPage
            initialTab={authTab}
            lang={lang}
            toggleLang={toggleLang}
            theme={theme}
            toggleTheme={toggleTheme}
            onLoginSuccess={(token, user) => {
              // Every login path must start from a clean workspace: without this
              // a session begun here inherited the previous account's keys, logs,
              // stats, selections and log filters.
              resetWorkspaceState();
              signIn(user, { token, tab: user.role === 'admin' ? 'dashboard' : 'wallet' });
              showToast(isZh ? `欢迎回来，${user.username}！` : `Welcome back, ${user.username}!`, 'success');
            }}
            onBackHome={() => setViewMode('landing')}
          />
        </Suspense>
      </div>
    </I18nContext.Provider>
  );
}

function ConsoleLogDetailModalSlot({ ctx }) {
  const {
    activeLogDetail, adminUser, copyToClipboard, focusSessionFilter, handleDeleteSingleLog,
    isZh, lang, modelRoutes, resetOffset, setActiveLogDetail, setCurrentTab, setPlayModality,
    setPlayModel, setPlaygroundScenario, setTraceSnapshotId, setViewMode, showToast,
  } = ctx;
  if (!activeLogDetail) return null;
  return (
    <LogDetailModal
      log={activeLogDetail}
      onClose={() => setActiveLogDetail(null)}
      onCopy={(txt) => copyToClipboard(txt)}
      onFilterBySession={(sid, field = 'session_id') => {
        // Only update the filter state: the logs-tab effect owns the fetch
        // and resets the page cursor. Fetching here as well issued the same
        // query twice on every click.
        const correlationType = normalizeCorrelationField(field);
        focusSessionFilter(sid, correlationType);
        resetOffset();
        setCurrentTab('logs');
        const label = correlationFilterLabel(correlationType, isZh);
        showToast(isZh ? `已按 ${label}: ${sid} 筛选` : `Filtered by ${label}: ${sid}`, 'info');
      }}
      onOpenTrace={adminUser?.role === 'admin' ? ((value, field = 'trace_id') => setTraceSnapshotId({ value, field })) : undefined}
      onDeleteLog={adminUser?.role === 'admin' ? handleDeleteSingleLog : undefined}
      onNavigate={(targetTab, model) => {
        if (targetTab === 'playground' && model) {
          setPlaygroundScenario(null);
          setPlayModel(model);
          setPlayModality(modelRoutes.find(route => route.model === model)?.modality || inferClientModality(model));
        }
        setCurrentTab(targetTab);
        setViewMode('console');
        setActiveLogDetail(null);
      }}
      lang={lang}
    />
  );
}

export function ConsoleGlobalModals({ ctx }) {
  const { activeQuickKey, copyToClipboard, curlExportCmd, lang, models, setActiveQuickKey, setCurlExportCmd } = ctx;
  return (
    <>
      {activeQuickKey && (
        <QuickStartModal
          apiKey={activeQuickKey}
          models={models}
          onClose={() => setActiveQuickKey(null)}
          onCopy={(txt) => copyToClipboard(txt)}
          lang={lang}
        />
      )}
      <ConsoleLogDetailModalSlot ctx={ctx} />
      {curlExportCmd && (
        <CurlExportModal
          curlCmd={curlExportCmd}
          onClose={() => setCurlExportCmd('')}
          onCopy={(txt) => copyToClipboard(txt)}
          lang={lang}
        />
      )}
    </>
  );
}

function AdminDefaultPasswordBanner({ isZh, onOpenPassword }) {
  return (
    <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/40 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in">
      <div className="flex items-center space-x-3.5">
        <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
            {isZh ? '安全风险预警：当前管理员账号使用默认初始密码' : 'Security Alert: Admin account is using default initial password'}
          </h4>
          <p className="text-xs text-rose-700 dark:text-rose-300/80 mt-0.5">
            {isZh ? '为保障网关控制台与算力资产安全，强烈建议您立即修改初始密码，避免未授权访问风险。' : 'To protect gateway security and compute assets, please change default password immediately.'}
          </p>
        </div>
      </div>
      <button
        onClick={onOpenPassword}
        className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium transition shrink-0 cursor-pointer flex items-center space-x-1.5"
      >
        <Lock className="w-3.5 h-3.5" />
        <span>{isZh ? '立即修改密码' : 'Change Password'}</span>
      </button>
    </div>
  );
}

function LowBalanceBanner({ balance, isZh, onOpenWallet }) {
  return (
    <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in">
      <div className="flex items-center space-x-3.5">
        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
          <AlertCircle className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            {balance <= 0 ? (isZh ? '钱包额度已耗尽 (余额不足)' : 'Wallet Balance Depleted') : (isZh ? '钱包余额偏低预警' : 'Low Wallet Balance Alert')}
          </h4>
          <p className="text-xs text-amber-700 dark:text-amber-300/80 mt-0.5">
            {isZh
              ? `当前可用额度为 ¥${balance.toFixed(4)}。为避免生产 API 接口调用中断，请及时充值或兑换卡密。`
              : `Current balance is ¥${balance.toFixed(4)}. Please top up or redeem cards to prevent API interruption.`}
          </p>
        </div>
      </div>
      <div className="flex items-center space-x-2 shrink-0">
        <button onClick={onOpenWallet} className="ui-btn-primary cursor-pointer">
          {isZh ? '前往充值 / 兑换卡密 →' : 'Top up / Redeem Card →'}
        </button>
      </div>
    </div>
  );
}

export function ConsoleStatusBanners({ adminUser, isZh, setAccountModalTab, setShowAccountModal, setCurrentTab }) {
  const balance = Number(adminUser?.balance || 0);
  return (
    <>
      {adminUser && adminUser.role === 'admin' && adminUser.is_default_password && (
        <AdminDefaultPasswordBanner
          isZh={isZh}
          onOpenPassword={() => { setAccountModalTab('password'); setShowAccountModal(true); }}
        />
      )}
      {adminUser && adminUser.role !== 'admin' && balance < 5 && (
        <LowBalanceBanner
          balance={balance}
          isZh={isZh}
          onOpenWallet={() => setCurrentTab('wallet')}
        />
      )}
    </>
  );
}
