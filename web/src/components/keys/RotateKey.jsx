import { useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw } from 'lucide-react';
import { apiJSON } from '../../api/client';
import useModalA11y from '../../hooks/useModalA11y';
import { copyToClipboard } from '../../config';

export default function RotateKey({ id, isZh, compact = false }) {
  const [open, setOpen] = useState(false);
  return <>
    <button
      type="button"
      className={compact ? 'ui-icon-btn border border-light bg-surface' : 'ui-btn-secondary ui-btn-sm'}
      onClick={() => setOpen(true)}
      title={isZh ? '轮换密钥' : 'Rotate key'}
      aria-label={isZh ? '轮换密钥' : 'Rotate key'}
    >
      {compact ? <RefreshCw className="w-3.5 h-3.5" /> : (isZh ? '轮换' : 'Rotate')}
    </button>
    {open && createPortal(<RotationDialog {...{ id, isZh }} close={() => setOpen(false)} />, document.body)}
  </>;
}

function RotationDialog({ id, isZh, close }) {
  const [secret, setSecret] = useState('');
  const [grace, setGrace] = useState(3600);
  const [until, setUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useModalA11y(true, () => { if (!busy) close(); });
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const body = { action, retire_at: until, grace_seconds: grace };
      if (action === 'confirm') body.credential = secret;
      const { data } = await apiJSON('/api/v1/admin/keys/' + id + '/rotation', action ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      } : {});
      setSecret(data.key || '');
      setUntil(data.retire_at || 0);
      if (action === 'confirm') setMessage(isZh ? '新密钥已启用' : 'New key activated');
      if (action === 'retire') setMessage(isZh ? '旧密钥已失效' : 'Old key revoked');
      if (!action && !(data.retire_at > Date.now() / 1000)) setMessage(isZh ? '没有过渡中的密钥' : 'No overlap in progress');
    } catch {
      setMessage(isZh ? '操作未确认，请查询状态并检查新密钥是否可用。' : 'Action unconfirmed. Check status and verify the new key.');
    } finally {
      setBusy(false);
    }
  }
  return <div className="fixed inset-0 z-[80] bg-black/50 p-4 grid place-items-center">
    <section role="dialog" aria-modal="true" aria-labelledby="rotate-title" className="ui-card p-5 max-w-lg w-full min-w-0 space-y-4">
      <h2 className="font-semibold" id="rotate-title">{isZh ? '轮换密钥' : 'Rotate key'} #{id}</h2>
      <p className="ui-meta">{isZh ? '新旧密钥共用预算、限流和历史。新密钥保存并启用前，现有密钥继续有效。' : 'Both credentials share limits and history. The existing key stays active until you activate its replacement.'}</p>
      <RotationActions {...{ secret, until, busy, isZh, setMessage, grace, setGrace, run }} />
      <div role="status" className="text-sm">{message}</div>
      <button type="button" disabled={busy} className="ui-btn-secondary" onClick={close}>{isZh ? '关闭' : 'Close'}</button>
    </section>
  </div>;
}

function RotationActions({ secret, until, busy, isZh, setMessage, grace, setGrace, run }) {
  const prior = until > Date.now() / 1000;
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    {secret ? <>
      <p className="text-sm">{isZh ? '仅显示一次，15 分钟内确认启用。关闭后可重新生成。' : 'Shown once. Activate within 15 minutes or generate a replacement.'}</p>
      <code className="block break-all select-all">{secret}</code>
      <button type="button" className="ui-btn-secondary" onClick={async () => setMessage(await copyToClipboard(secret)
        ? (isZh ? '已复制' : 'Copied') : (isZh ? '请手动复制' : 'Copy manually'))}>{isZh ? '复制' : 'Copy'}</button>
      <label className="block">{isZh ? '旧密钥过渡期' : 'Overlap'}
        <select className="ui-field" value={grace} onChange={e => setGrace(Number(e.target.value))}>
          <option value={0}>{isZh ? '立即失效' : 'Revoke immediately'}</option>
          <option value={3600}>1 h</option><option value={86400}>24 h</option>
        </select>
      </label>
      <button type="button" className="ui-btn-primary" onClick={() => run('confirm')}>{isZh ? '已保存，启用新密钥' : 'Saved, activate key'}</button>
    </> : <div className="flex gap-2 flex-wrap">
      {prior ? <>
        <p className="w-full">{isZh ? '旧密钥到期时间' : 'Old key expires'} {new Date(until * 1000).toLocaleString()}</p>
        <button type="button" className="ui-btn-danger" onClick={() => run('retire')}>{isZh ? '立即停用旧密钥' : 'Revoke old key now'}</button>
      </> : <button type="button" className="ui-btn-primary" onClick={() => run('prepare')}>{isZh ? '生成新密钥' : 'Generate replacement'}</button>}
      <button type="button" className="ui-btn-secondary" onClick={() => run()}>{isZh ? '查询过渡期' : 'Check overlap'}</button>
    </div>}
  </fieldset>;
}
