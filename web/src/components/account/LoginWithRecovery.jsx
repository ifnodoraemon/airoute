import { useState } from 'react';

export default function LoginWithRecovery({ children, isZh, onSubmit }) {
  const [recover, setRecover] = useState(false);
  if (recover) return <PasswordRecovery isZh={isZh} back={() => setRecover(false)} />;
  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4">{children}</form>
      <button className="ui-btn-ghost ui-btn-sm self-start -ml-2" type="button" onClick={() => setRecover(true)}>
        {isZh ? '忘记密码？' : 'Forgot password?'}
      </button>
    </>
  );
}

function PasswordRecovery({ isZh, back }) {
  const [step, setStep] = useState('send');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reset = step === 'reset';
  async function submit(event) {
    event.preventDefault();
    const { email, code, new_password, confirm } = Object.fromEntries(new FormData(event.currentTarget));
    if (reset && new_password !== confirm) return setError(isZh ? '两次密码不一致' : 'Passwords do not match');
    setBusy(true);
    setError('');
    try {
      const result = await fetch('/api/v1/auth/' + (reset ? 'reset-password' : 'forgot-password'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, new_password }),
      });
      const body = await result.json();
      if (!result.ok || body.code !== 0) throw new Error(body.error);
      setStep(reset ? 'done' : 'reset');
    } catch (err) {
      setError(err.message || (isZh ? '请稍后重试' : 'Try again later'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" onSubmit={submit}>
      <h3 className="font-semibold text-primary">{isZh ? '找回密码' : 'Recover password'}</h3>
      {step === 'done' ? <p role="status">{isZh ? '密码已重置，所有旧会话已失效。请重新登录。' : 'Password reset. All previous sessions ended. Sign in again.'}</p> : (
        <>
          <p className="ui-meta">{isZh ? '仅限已验证邮箱的本地用户。OAuth 用户请通过原平台登录，管理员请联系运维。' : 'For verified local accounts. Use your OAuth provider or contact operations for admin access.'}</p>
          <label className="ui-label">{isZh ? '已验证邮箱' : 'Verified email'}
            <input required type="email" name="email" autoComplete="email" readOnly={reset || busy} className="ui-field" />
          </label>
          {reset && <RecoveryFields isZh={isZh} />}
          <button className="ui-btn-primary" disabled={busy} type="submit">
            {reset ? (isZh ? '重置密码' : 'Reset password') : (isZh ? '发送找回验证码' : 'Send recovery code')}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-primary">{error}</p>}
      <button disabled={busy} className="ui-btn-secondary" type="button" onClick={back}>{isZh ? '返回登录' : 'Back to sign in'}</button>
    </form>
  );
}

function RecoveryFields({ isZh }) {
  return (
    <>
      <p role="status" className="ui-meta">{isZh ? '若邮箱符合条件，将收到 10 分钟内有效的验证码。未收到请一分钟后返回重试。' : 'Eligible addresses receive a code valid for 10 minutes. Retry after one minute.'}</p>
      <label className="ui-label">{isZh ? '邮箱验证码' : 'Email code'}
        <input name="code" autoComplete="one-time-code" required className="ui-field" />
      </label>
      <label className="ui-label">{isZh ? '新密码（12 至 72 字节）' : 'New password (12–72 bytes)'}
        <input type="password" name="new_password" autoComplete="new-password" required className="ui-field" />
      </label>
      <label className="ui-label">{isZh ? '确认新密码' : 'Confirm new password'}
        <input type="password" name="confirm" autoComplete="new-password" required className="ui-field" />
      </label>
    </>
  );
}
