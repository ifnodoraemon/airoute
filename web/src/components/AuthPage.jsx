import LoginWithRecovery from './account/LoginWithRecovery';
import { useAuthForm } from '../hooks/useAuthForm';
import {
  AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff,
  Globe, Lock, Mail, Moon, RefreshCw, Sun, User, Zap,
} from 'lucide-react';
import AuthOAuthButtons from './AuthOAuthButtons';
import OneTimeKeyDialog from './OneTimeKeyDialog';

function AuthPageRegisterForm({
  codeCountdown, handleRegisterSubmit, handleSendCode, isZh, loading, regCode, regEmail, regPassword,
  regUsername, sendingCode, setRegCode, setRegEmail, setRegPassword, setRegUsername, setShowPassword,
  showPassword, sysConfig,
}) {
  return (
    <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
      <div>
        <label className="ui-label font-medium">{isZh ? '登录用户名 *' : 'Username *'}</label>
        <div className="relative">
          <User className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            required
            value={regUsername}
            onChange={(e) => setRegUsername(e.target.value)}
            placeholder={isZh ? '至少 3 个字符 (字母、数字)' : 'At least 3 characters (letters, numbers)'}
            className="ui-field pl-9 pr-3"
          />
        </div>
      </div>

      <div>
        <label className="ui-label font-medium">{isZh ? '电子邮箱 *' : 'Email Address *'}</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="email"
            required
            value={regEmail}
            onChange={(e) => setRegEmail(e.target.value)}
            placeholder="name@example.com"
            className="ui-field pl-9 pr-3"
          />
        </div>
      </div>

      {sysConfig.require_email_verification && (
        <div>
          <label className="ui-label font-medium">{isZh ? '邮箱验证码 *' : 'Verification Code *'}</label>
          <div className="flex gap-2">
            <input
              type="text"
              required
              maxLength={6}
              value={regCode}
              onChange={(e) => setRegCode(e.target.value)}
              placeholder={isZh ? '6 位数字验证码' : '6-digit code'}
              className="ui-field flex-1 font-mono tracking-widest text-center"
            />
            <button
              type="button"
              disabled={sendingCode || codeCountdown > 0}
              onClick={handleSendCode}
              className="ui-btn-secondary shrink-0"
            >
              {sendingCode ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : codeCountdown > 0 ? (
                isZh ? `${codeCountdown}s 后重发` : `Resend in ${codeCountdown}s`
              ) : (
                isZh ? '获取验证码' : 'Get Code'
              )}
            </button>
          </div>
        </div>
      )}

      <div>
        <label className="ui-label font-medium">{isZh ? '设置密码 *' : 'Set Password *'}</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            value={regPassword}
            onChange={(e) => setRegPassword(e.target.value)}
            placeholder={isZh ? '至少 6 个字符' : 'At least 6 characters'}
            className="ui-field pl-9 pr-10 font-mono"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={showPassword ? (isZh ? '隐藏密码' : 'Hide password') : (isZh ? '显示密码' : 'Show password')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary hover:text-primary cursor-pointer"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <button type="submit" disabled={loading} className="ui-btn-primary w-full py-2.5 text-xs font-semibold">
        {loading ? (
          <RefreshCw className="w-4 h-4 animate-spin" />
        ) : (
          <>
            <span>{isZh ? '完成注册并进入工作台' : 'Complete Registration & Enter Console'}</span>
            <ArrowRight className="w-4 h-4" />
          </>
        )}
      </button>
    </form>
  );
}

export default function AuthPage({
  initialTab = 'login',
  onLoginSuccess,
  onBackHome,
  lang = 'zh',
  toggleLang,
  theme,
  toggleTheme,
}) {
  const isZh = lang === 'zh';
  const form = useAuthForm({ initialTab, lang, onLoginSuccess });
  const {
    activeTab, setActiveTab, username, setUsername, password, setPassword, showPassword, setShowPassword,
    loading, error, successMsg, sysConfig, registrationResult, handleLoginSubmit, handleOAuthLogin,
    completeRegistration,
  } = form;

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

      <div className="relative max-w-md w-full mx-auto my-auto py-8">
        <div className="ui-card p-7 sm:p-8 shadow-lg space-y-6">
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

          {sysConfig.allow_registration && (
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

          {activeTab === 'login' ? (
            <LoginWithRecovery isZh={isZh} onSubmit={handleLoginSubmit}>
              <div>
                <label className="ui-label font-medium">{isZh ? '用户名 / 绑定邮箱' : 'Username / Email'}</label>
                <div className="relative">
                  <User className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={isZh ? '输入用户名或登录邮箱' : 'Enter username or email'}
                    className="ui-field pl-9 pr-3"
                  />
                </div>
              </div>

              <div>
                <label className="ui-label font-medium">{isZh ? '登录密码' : 'Password'}</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isZh ? '输入账户密码' : 'Enter account password'}
                    className="ui-field pl-9 pr-10 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? (isZh ? '隐藏密码' : 'Hide password') : (isZh ? '显示密码' : 'Show password')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary hover:text-primary cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading} className="ui-btn-primary w-full py-2.5 text-xs font-semibold">
                {loading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>{isZh ? '登录工作台' : 'Sign In to Console'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </LoginWithRecovery>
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
