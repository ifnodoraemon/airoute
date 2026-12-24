import LoginWithRecovery from './account/LoginWithRecovery';
import { useAuthForm } from '../hooks/useAuthForm';
import {
  AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Key, Lock, Mail, RefreshCw, User, X,
} from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import AuthOAuthButtons from './AuthOAuthButtons';
import OneTimeKeyDialog from './OneTimeKeyDialog';

function LoginModalRegisterForm({
  codeCountdown, handleRegisterSubmit, handleSendCode, isZh, loading, regCode, regEmail, regPassword,
  regUsername, sendingCode, setRegCode, setRegEmail, setRegPassword, setRegUsername, setShowPassword,
  showPassword, sysConfig,
}) {
  return (
    <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
      <div>
        <label className="ui-label font-medium">{isZh ? '用户名' : 'Username'}</label>
        <div className="relative">
          <User className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            required
            type="text"
            value={regUsername}
            onChange={(e) => setRegUsername(e.target.value)}
            placeholder={isZh ? '字母/数字，至少 3 字符' : 'Letters/digits, min 3 chars'}
            className="ui-field pl-9 pr-3"
          />
        </div>
      </div>

      <div>
        <label className="ui-label font-medium">{isZh ? '邮箱地址' : 'Email Address'}</label>
        <div className="relative">
          <Mail className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            required
            type="email"
            value={regEmail}
            onChange={(e) => setRegEmail(e.target.value)}
            placeholder="your-name@company.com"
            className="ui-field pl-9 pr-3"
          />
        </div>
      </div>

      {sysConfig.require_email_verification && (
        <div>
          <label className="ui-label font-medium">{isZh ? '邮箱验证码' : 'Email Verification Code'}</label>
          <div className="flex gap-2">
            <input
              required
              type="text"
              maxLength={6}
              value={regCode}
              onChange={(e) => setRegCode(e.target.value)}
              placeholder={isZh ? '6 位验证码' : '6-digit code'}
              className="ui-field flex-1 font-mono"
            />
            <button
              type="button"
              onClick={handleSendCode}
              disabled={sendingCode || codeCountdown > 0}
              className="ui-btn-secondary ui-btn-sm text-brand-active font-medium whitespace-nowrap"
            >
              {sendingCode ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin mx-auto" />
              ) : codeCountdown > 0 ? (
                `${codeCountdown}s ${isZh ? '后重试' : 'retry'}`
              ) : (
                isZh ? '获取验证码' : 'Send Code'
              )}
            </button>
          </div>
        </div>
      )}

      <div>
        <label className="ui-label font-medium">{isZh ? '设置密码' : 'Password'}</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            required
            type={showPassword ? 'text' : 'password'}
            value={regPassword}
            onChange={(e) => setRegPassword(e.target.value)}
            placeholder={isZh ? '至少 6 位字符' : 'At least 6 characters'}
            className="ui-field pl-9 pr-10"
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

      <div className="pt-2">
        <button type="submit" disabled={loading} className="ui-btn-primary w-full gap-2 font-semibold">
          {loading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>{isZh ? '正在创建账号...' : 'Creating account...'}</span>
            </>
          ) : (
            <>
              <span>{isZh ? '立即注册并登录' : 'Register & Enter'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}

export default function LoginModal({ isOpen, onClose, onLoginSuccess, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const form = useAuthForm({ isOpen, lang, onLoginSuccess, onClose });
  const {
    activeTab, setActiveTab, username, setUsername, password, setPassword, showPassword, setShowPassword,
    loading, error, setError, successMsg, setSuccessMsg, sysConfig, registrationResult,
    handleLoginSubmit, handleOAuthLogin, completeRegistration,
  } = form;

  const requestClose = () => { if (!loading && !registrationResult) onClose(); };
  useModalA11y(isOpen, requestClose);
  if (!isOpen) return null;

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
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title-1"
        className="bg-surface border border-light rounded-xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between border-b border-light pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-selected border border-brand/25 flex items-center justify-center text-brand-active shrink-0">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <h3 id="login-modal-title-1" className="font-semibold text-sm text-primary tracking-tight">
                {isZh ? 'Airoute 统一门户' : 'Airoute Portal'}
              </h3>
              <p className="ui-meta">{isZh ? '统一身份验证与额度管理' : 'Unified Auth & Quota Management'}</p>
            </div>
          </div>
          <button type="button" onClick={requestClose} aria-label={isZh ? '关闭弹窗' : 'Close dialog'} className="ui-icon-btn">
            <X className="w-4 h-4" />
          </button>
        </div>

        {sysConfig.allow_registration && (
          <div className="grid grid-cols-2 gap-1 bg-subtle p-1 rounded-lg text-xs font-medium border border-light">
            {[['login', '账号登录', 'Sign In'], ['register', '注册账号', 'Register']].map(([id, zh, en]) => (
              <button
                key={id}
                type="button"
                onClick={() => { setActiveTab(id); setError(''); setSuccessMsg(''); }}
                className={`py-2 rounded-md transition-colors cursor-pointer ${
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
              <label className="ui-label font-medium">{isZh ? '用户名或绑定邮箱' : 'Username or Email'}</label>
              <div className="relative">
                <User className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  required
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={isZh ? 'admin / 注册用户名 / 邮箱' : 'admin / username / email'}
                  className="ui-field pl-9 pr-3"
                />
              </div>
            </div>

            <div>
              <label className="ui-label font-medium">{isZh ? '登录密码' : 'Password'}</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isZh ? '密码' : 'Password'}
                  className="ui-field pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary hover:text-primary transition-colors cursor-pointer"
                  title={showPassword ? (isZh ? '隐藏密码' : 'Hide password') : (isZh ? '显示密码' : 'Show password')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button type="submit" disabled={loading} className="ui-btn-primary w-full gap-2 font-semibold">
                {loading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{isZh ? '正在登录...' : 'Signing in...'}</span>
                  </>
                ) : (
                  <>
                    <span>{isZh ? '登录平台' : 'Sign In'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>

            <AuthOAuthButtons
              githubEnabled={sysConfig.oauth_github_enabled}
              googleEnabled={sysConfig.oauth_google_enabled}
              onOAuthLogin={handleOAuthLogin}
              disabled={loading}
              dividerLabel={isZh ? '快速三方登录' : 'Social Sign-in'}
              compact
              isZh={isZh}
            />
          </LoginWithRecovery>
        ) : (
          <LoginModalRegisterForm {...form} isZh={isZh} />
        )}
      </div>
    </div>
  );
}
