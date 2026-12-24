import { useEffect, useState } from 'react';

const base = '/api/v1/user/account';

async function accountRequest(request, path = '', data) {
  const options = data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {};
  const response = await request(base + path, options);
  if (path === '/export' && response.ok) {
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'airoute-account.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const result = await response.json();
  if (!response.ok || result.code !== 0) throw new Error(result.error || 'Request failed');
  return result.data;
}

export default function AccountLifecycleTab({ isZh, request, onClosed }) {
  const [info, setInfo] = useState(null);
  const [action, setAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    accountRequest(request).then(data => { if (active) setInfo(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [request]);

  async function run(path, data) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await accountRequest(request, path, data);
      if (path === '/close') onClosed();
      if (path === '/code') setNotice(isZh ? '验证码已发送，10 分钟内有效。' : 'Code sent. Valid for 10 minutes.');
      if (path === '/verify') {
        setInfo(await accountRequest(request));
        setAction('');
        setNotice(isZh ? '邮箱已验证。' : 'Email verified.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 text-sm text-primary">
      <p className="ui-meta">{isZh ? '导出个人资料、密钥公开标识、订单、钱包流水和用量。请妥善保管下载文件。' : 'Download your profile, public key IDs, orders, wallet activity and usage. Store this file securely.'}</p>
      <button type="button" className="ui-btn-secondary" disabled={busy} onClick={() => run('/export')}>
        {isZh ? '导出个人数据' : 'Export my data'}
      </button>
      {info && !action && <AccountOptions {...{ info, isZh }} start={purpose => { setNotice(''); setError(''); setAction(purpose); }} />}
      {info && action && <AccountConfirmation {...{ action, info, busy, isZh, run }} cancel={() => { setAction(''); setNotice(''); setError(''); }} />}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function AccountOptions({ info, isZh, start }) {
  if (info.kind === 'admin') return <p>{isZh ? '管理员请联系运维处理账号找回或注销。' : 'Contact operations for admin recovery or closure.'}</p>;
  const hasBalance = info.balance_units !== '0';
  const showFreshLoginHint = info.close_requires_fresh_login && !info.fresh_login;
  return (
    <div className="space-y-3 border-t border-light pt-4">
      {info.kind === 'oauth' ? (
        <p>{isZh ? '请通过 OAuth 提供方找回账号。' : 'Use your OAuth provider for account recovery.'}</p>
      ) : !info.can_verify ? (
        <p>{isZh ? '暂无可验证邮箱，请联系管理员。' : 'Contact support to set up your email.'}</p>
      ) : (
        <>
          <p className="break-all">{info.email} · {info.verified ? (isZh ? '已验证' : 'Verified') : (isZh ? '未验证' : 'Unverified')}</p>
          {!info.verified && <button type="button" className="ui-btn-primary" onClick={() => start('verify')}>{isZh ? '验证找回邮箱' : 'Verify recovery email'}</button>}
        </>
      )}
      {hasBalance && <p>{isZh ? '存在余额或欠款，请联系管理员人工结清后再注销。' : 'Contact support to settle your balance or debt before closure.'}</p>}
      {info.pending && <p>{isZh ? '有在途业务或企业关联，请联系管理员处理后再注销。' : 'Contact support to resolve pending activity or organization membership.'}</p>}
      {!hasBalance && !info.pending && showFreshLoginHint && (
        <p>{isZh ? '请重新通过 OAuth 登录后在 15 分钟内完成注销确认。' : 'Re-authenticate with your OAuth provider and close within 15 minutes.'}</p>
      )}
      {info.can_close && !showFreshLoginHint && (
        <button type="button" className="ui-btn-danger" onClick={() => start('close')}>{isZh ? '注销账号' : 'Close account'}</button>
      )}
    </div>
  );
}

function AccountConfirmation({ action, info, busy, isZh, run, cancel }) {
  const closing = action === 'close';
  const needsCode = !closing || info.close_requires_code !== false;
  const needsPassword = !closing || info.close_requires_password !== false;
  const submit = event => {
    event.preventDefault();
    run('/' + action, Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form onSubmit={submit} className="space-y-3 border-t border-light pt-4">
      {closing && <p>{isZh ? '永久停用账号、清除个人联系资料并撤销所有 API 密钥。账务记录按法规保留用于对账。此操作无法撤销。' : 'Permanently close this account, erase personal contact details, and revoke all API keys. Financial records remain for reconciliation. This cannot be undone.'}</p>}
      {needsCode && info.email && <p className="break-all">{info.email}</p>}
      {needsCode && (
        <>
          <button type="button" disabled={busy} className="ui-btn-secondary" onClick={() => run('/code', { purpose: action })}>{isZh ? '发送邮箱验证码' : 'Send email code'}</button>
          <label className="block">{isZh ? '邮箱验证码' : 'Email code'}<input required className="ui-field" name="code" autoComplete="one-time-code" /></label>
        </>
      )}
      {needsPassword && (
        <label className="block">{isZh ? '当前密码' : 'Current password'}<input required className="ui-field" type="password" name="password" autoComplete="current-password" /></label>
      )}
      {closing && <label className="block">{isZh ? '输入用户名确认注销' : 'Type your username to confirm'} · {info.username}
        <input required name="confirm" className="ui-field" autoComplete="off" />
      </label>}
      <div className="flex gap-2">
        <button type="button" className="ui-btn-secondary" disabled={busy} onClick={cancel}>{isZh ? '取消' : 'Cancel'}</button>
        <button type="submit" className={closing ? 'ui-btn-danger' : 'ui-btn-primary'} disabled={busy}>
          {closing ? (isZh ? '永久注销账号' : 'Permanently close account') : (isZh ? '确认验证' : 'Verify email')}
        </button>
      </div>
    </form>
  );
}
