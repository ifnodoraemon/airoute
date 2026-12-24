import { useAuthForm } from '../hooks/useAuthForm';
import { AlertCircle, ArrowLeft, CheckCircle2, Globe, Moon, Sun, Zap } from 'lucide-react';
import AuthOAuthButtons from './AuthOAuthButtons';
import { AuthPageLoginForm, AuthPageRegisterForm } from './AuthPageForms';
import OneTimeKeyDialog from './OneTimeKeyDialog';

function AuthPageHeader({ isZh, onBackHome, theme, toggleLang, toggleTheme }) {
  return (
    <div className="relative max-w-md w-full mx-auto flex items-center justify-between">
      <button type="button" onClick={onBackHome} className="ui-btn-ghost ui-btn-sm">
        <ArrowLeft className="w-4 h-4" />
        <span>{isZh ? '返回产品门户' : 'Back to Portal'}</span>
      </button>
      <div className="flex items-center gap-2">
        {toggleTheme && (
          <button type="button" onClick={toggleTheme} className="ui-btn-secondary p-2" aria-label={isZh ? '切换主题' : 'Toggle theme'}>
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-secondary" />}
          </button>
        )}
        {toggleLang && (
          <button type="button" onClick={toggleLang} className="ui-btn-secondary ui-btn-sm">
            <Globe className="w-3.5 h-3.5 text-brand-active" />
            <span>{isZh ? 'EN' : '中'}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function AuthPageCardHeader({ activeTab, isZh, setActiveTab, allowRegistration }) {
  return (
    <>
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-brand flex items-center justify-center text-white shadow-[0_1px_2px_rgba(41,82,255,0.3)]">
            <Zap className="w-4 h-4 fill-white" />
          </span>
          <span className="font-semibold text-base tracking-tight text-primary">Airoute</span>
        </div>
        <h2 className="text-xl font-semibold text-primary tracking-tight">
          {activeTab === 'login' ? (isZh ? '欢迎回来' : 'Welcome Back') : (isZh ? '账号注册' : 'Create Account')}
        </h2>
      </div>

      {allowRegistration && (
        <div className="flex p-1 bg-subtle rounded-lg border border-light">
          {[['login', '账号登录', 'Sign In'], ['register', '新用户注册', 'Register']].map(([id, zh, en]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === id ? 'bg-surface text-brand-active font-semibold shadow-2xs' : 'text-secondary hover:text-primary'
              }`}
            >
              {isZh ? zh : en}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function AuthPageAlerts({ error, successMsg }) {
  return (
    <>
      {error && (
        <div role="alert" className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div role="status" className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
    </>
  );
}

export default function AuthPage({
  initialTab = 'login', onLoginSuccess, onBackHome, lang = 'zh', toggleLang, theme, toggleTheme,
}) {
  const isZh = lang === 'zh';
  const form = useAuthForm({ initialTab, lang, onLoginSuccess });
  const { activeTab, setActiveTab, loading, error, successMsg, sysConfig, registrationResult, handleOAuthLogin, completeRegistration } = form;

  if (registrationResult) {
    return (
      <OneTimeKeyDialog
        credential={registrationResult.api_key}
        username={registrationResult.user?.username}
        lang={lang}
        onClose={completeRegistration}
      />
    );
  }

  return (
    <div className="relative min-h-screen bg-page text-primary flex flex-col justify-between py-10 px-4 sm:px-6 lg:px-8 selection:bg-brand selection:text-white overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border-light)_1px,transparent_1px)] [background-size:22px_22px] opacity-50 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_20%,#000_35%,transparent_100%)]"
      />
      <AuthPageHeader {...{ isZh, onBackHome, theme, toggleLang, toggleTheme }} />
      <div className="relative max-w-md w-full mx-auto my-auto py-8">
        <div className="ui-card p-7 sm:p-8 shadow-lg space-y-6">
          <AuthPageCardHeader activeTab={activeTab} isZh={isZh} setActiveTab={setActiveTab} allowRegistration={sysConfig.allow_registration} />
          <AuthPageAlerts error={error} successMsg={successMsg} />
          {activeTab === 'login' ? (
            <AuthPageLoginForm {...form} isZh={isZh} />
          ) : (
            <AuthPageRegisterForm {...form} isZh={isZh} />
          )}
          <AuthOAuthButtons
            githubEnabled={sysConfig.oauth_github_enabled}
            googleEnabled={sysConfig.oauth_google_enabled}
            onOAuthLogin={handleOAuthLogin}
            disabled={loading}
            dividerLabel={isZh ? '企业第三方单点登录' : 'Enterprise SSO Login'}
            isZh={isZh}
          />
        </div>
      </div>
      <div className="relative max-w-md w-full mx-auto text-center ui-meta">
        © {new Date().getFullYear()} Airoute · {isZh ? '极简高性能 AI 路由器' : 'Minimalist High-Performance AI Router'}
      </div>
    </div>
  );
}
