import LoginWithRecovery from './account/LoginWithRecovery';
import { ArrowRight, Eye, EyeOff, Lock, Mail, RefreshCw, User } from 'lucide-react';

function AuthPasswordField({ isZh, label, placeholder, value, onChange, showPassword, setShowPassword }) {
  return (
    <div>
      <label className="ui-label font-medium">{label}</label>
      <div className="relative">
        <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type={showPassword ? 'text' : 'password'}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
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
  );
}

function AuthEmailCodeField({ codeCountdown, handleSendCode, isZh, regCode, sendingCode, setRegCode }) {
  return (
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
  );
}

function AuthSubmitButton({ label, loading }) {
  return (
    <button type="submit" disabled={loading} className="ui-btn-primary w-full py-2.5 text-xs font-semibold">
      {loading ? (
        <RefreshCw className="w-4 h-4 animate-spin" />
      ) : (
        <>
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" />
        </>
      )}
    </button>
  );
}

export function AuthPageLoginForm({
  handleLoginSubmit, isZh, loading, password, setPassword, setShowPassword, setUsername, showPassword, username,
}) {
  return (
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

      <AuthPasswordField
        isZh={isZh}
        label={isZh ? '登录密码' : 'Password'}
        placeholder={isZh ? '输入账户密码' : 'Enter account password'}
        value={password}
        onChange={setPassword}
        showPassword={showPassword}
        setShowPassword={setShowPassword}
      />

      <AuthSubmitButton label={isZh ? '登录工作台' : 'Sign In to Console'} loading={loading} />
    </LoginWithRecovery>
  );
}

export function AuthPageRegisterForm({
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
        <AuthEmailCodeField {...{ codeCountdown, handleSendCode, isZh, regCode, sendingCode, setRegCode }} />
      )}

      <AuthPasswordField
        isZh={isZh}
        label={isZh ? '设置密码 *' : 'Set Password *'}
        placeholder={isZh ? '至少 6 个字符' : 'At least 6 characters'}
        value={regPassword}
        onChange={setRegPassword}
        showPassword={showPassword}
        setShowPassword={setShowPassword}
      />

      <AuthSubmitButton
        label={isZh ? '完成注册并进入工作台' : 'Complete Registration & Enter Console'}
        loading={loading}
      />
    </form>
  );
}
