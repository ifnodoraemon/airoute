import { useEffect, useState } from 'react';
import { apiJSON } from '../api/client';

const base = '/api/v1/admin/ops';
const btn = 'ui-btn-secondary ui-btn-sm focus-visible:ring-2 focus-visible:ring-brand/35';
const input = 'rounded-md border border-light bg-surface px-2 py-1 text-primary focus-visible:ring-2 focus-visible:ring-brand/35';
const row = 'flex flex-wrap items-center gap-3 py-2 text-sm';
const numbers = 'font-mono tabular-nums';

export default function DashboardOps({ zh }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 border-t border-light pt-3">
      <button type="button" className={btn} aria-expanded={open} onClick={() => setOpen(!open)}>
        {zh ? '客户经营、渠道质量与告警投递' : 'Customers, channel quality and delivery'}
      </button>
      {open && <OpsPanel zh={zh} />}
    </div>
  );
}

function OpsPanel({ zh }) {
  const [tab, setTab] = useState(0);
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    apiJSON(base).then(value => {
      if (live) setData(value);
    }).catch(() => {
      if (live) setError(zh ? '读取失败，请刷新' : 'Could not load data. Refresh to retry.');
    });
    return () => { live = false; };
  }, [version, zh]);

  function refresh() {
    setError('');
    setVersion(v => v + 1);
  }

  async function save(path, body) {
    setBusy(true);
    setNotice('');
    try {
      await apiJSON(base + path, body ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method: 'POST' });
      setNotice(body ? (zh ? '已保存' : 'Saved') : (zh ? '已入队，稍后刷新查看结果' : 'Queued. Refresh to see the result.'));
      refresh();
    } catch (err) {
      setError(err.message || (zh ? '操作失败' : 'Request failed'));
    } finally {
      setBusy(false);
    }
  }

  const tabs = zh ? ['客户趋势', '渠道质量', '外部投递'] : ['Customers', 'Channels', 'Delivery'];
  return (
    <div className="mt-2">
      <div className={row}>
        {tabs.map((title, i) => <button type="button" key={title} aria-pressed={tab === i}
          className={tab === i ? 'ui-btn-primary ui-btn-sm' : btn} onClick={() => setTab(i)}>{title}</button>)}
        <button type="button" className={btn + ' ml-auto'} onClick={refresh}>{zh ? '刷新' : 'Refresh'}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p>{zh ? '读取中…' : 'Loading…'}</p>}
      {data && tab === 0 && <Customers {...{ zh, save, busy }} list={data.customers} />}
      {data && tab === 1 && <Channels zh={zh} list={data.channels} />}
      {data && tab === 2 && <Delivery {...{ zh, data, save, busy }} />}
    </div>
  );
}

function Customers({ zh, save, busy, list }) {
  const [silent, setSilent] = useState(false);
  const [query, setQuery] = useState('');
  const active = list.filter(c => c.current > 0).length;
  const filtered = list.filter(c => (!silent || !c.current) && c.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <div className={row}>
        <span className={numbers}>{zh ? '近 7 天活跃' : 'Active in 7 days'} {active} · {zh ? '沉默' : 'Silent'} {list.length - active}</span>
        <input className={input} aria-label={zh ? '搜索客户' : 'Search customers'} placeholder={zh ? '搜索客户' : 'Search customers'}
          value={query} onChange={e => setQuery(e.target.value)} />
        <label><input type="checkbox" checked={silent} onChange={() => setSilent(!silent)} /> {zh ? '仅沉默' : 'Silent only'}</label>
      </div>
      <p className="text-xs text-secondary">{zh ? '请求量按前 7 天 → 近 7 天展示。续费前 7 天发站内信，清空日期并保存可取消。' : 'Requests in previous → latest 7 days. Inbox reminder 7 days before renewal. Clear the date and save to cancel.'}</p>
      <div className="max-h-80 divide-y divide-light overflow-auto">
        {!filtered.length && <p className="py-3">{zh ? '暂无匹配客户' : 'No matching customers'}</p>}
        {filtered.map(c => (
          <form className={row} key={c.id + ':' + c.renewal} onSubmit={e => {
            e.preventDefault();
            save('/customers/' + c.id + '/renewal', { date: e.currentTarget.elements.renewal.value });
          }}>
            <strong className="break-all">{c.name}</strong>
            <span>{c.current ? (zh ? '活跃' : 'Active') : (zh ? '沉默' : 'Silent')}</span>
            <span className={numbers}>{c.previous} → {c.current}</span>
            {c.reminded && <span>{zh ? '已提醒' : 'Reminded'}</span>}
            <label className="ml-auto">{zh ? '续费日期' : 'Renewal'} <input type="date" name="renewal" className={input + ' ' + numbers}
              min={new Date().toISOString().slice(0, 10)} defaultValue={c.renewal} /></label>
            <button type="submit" disabled={busy} className={btn}>{zh ? '保存' : 'Save'}</button>
          </form>
        ))}
      </div>
    </>
  );
}

function Channels({ zh, list }) {
  const headers = zh ? ['渠道', '请求', 'SLA', '故障时长', '平均延迟', '质量评分'] : ['Channel', 'Requests', 'SLA', 'Outage', 'Mean latency', 'Score'];
  return (
    <div className="max-h-80 overflow-auto">
      <p className="py-2 text-xs text-secondary">{zh ? '近 7 天按终端请求成功率计算 SLA，质量评分综合成功率和平均延迟。故障时间按断路器异常区间合并。' : '7-day SLA uses terminal success rate. Score factors in mean latency. Breaker outages are merged across instances.'}</p>
      <table className="w-full whitespace-nowrap text-left">
        <thead><tr>{headers.map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody className={numbers + ' divide-y divide-light'}>
          {list.map(c => <tr key={c.name}>
            <td className="p-2">{c.name}</td><td>{c.requests}</td>
            <td>{c.sla == null ? '—' : c.sla.toFixed(2) + '%'}</td>
            <td>{(c.outage_ms / 1000).toFixed(1)} s</td>
            <td>{c.requests ? Math.round(c.latency_ms) + ' ms' : '—'}</td>
            <td>{c.quality == null ? '—' : c.quality.toFixed(1)}</td>
          </tr>)}
        </tbody>
      </table>
      {!list.length && <p>{zh ? '暂无渠道' : 'No channels'}</p>}
    </div>
  );
}

function Delivery({ zh, data, save, busy }) {
  const { settings, configured, deliveries } = data;
  const enabled = Boolean(settings.enabled_since);
  const labels = zh ? { open: '触发', recovery: '恢复', escalate: '升级', test: '测试', failed: '失败', queued: '待投递', sending: '发送中', sent: '已送达', cancelled: '已取消' } : {};
  return (
    <>
      {!configured && <p className="text-secondary">{zh ? '请先设置 AIROUTE_OPS_WEBHOOK 并重启网关。' : 'Set AIROUTE_OPS_WEBHOOK and restart the gateway.'}</p>}
      <form className={row} key={settings.enabled_since + ':' + settings.minutes} onSubmit={e => {
        e.preventDefault();
        const fields = e.currentTarget.elements;
        save('/settings', { enabled: fields.enabled.checked, minutes: Number(fields.minutes.value) });
      }}>
        <label><input type="checkbox" name="enabled" defaultChecked={enabled} disabled={!configured && !enabled} /> {zh ? '启用 HTTPS 投递' : 'Enable HTTPS delivery'}</label>
        <label>{zh ? '未确认升级（分钟）' : 'Escalation delay (min)'} <input className={input + ' w-24 ' + numbers}
          type="number" required min="1" max="10080" name="minutes" defaultValue={settings.minutes} /></label>
        <button type="submit" className={btn} disabled={busy}>{zh ? '保存' : 'Save'}</button>
        <button type="button" className={btn} disabled={busy || !enabled || !configured} onClick={() => save('/test')}>{zh ? '发送外部测试' : 'Send external test'}</button>
      </form>
      <p className="text-secondary text-xs">{data.escalation_target ? (zh ? '已配置独立升级地址' : 'Separate escalation endpoint') : (zh ? '升级发送至主地址' : 'Escalations use the primary endpoint')}</p>
      <ul className="max-h-72 overflow-auto divide-y divide-light">
        {!deliveries.length && <li className="py-2">{zh ? '暂无投递记录' : 'No deliveries'}</li>}
        {deliveries.map(d => <li key={d.id + d.phase} className={row}>
          <span className={numbers}>#{d.id} · {new Date(d.updated).toLocaleString()}</span>
          <span>{labels[d.phase] || d.phase} · {labels[d.state] || d.state}</span>
          <span className={numbers}>{d.attempts}/5 {d.result}</span>
          {d.state === 'failed' && <button type="button" className={btn} disabled={busy || !enabled || !configured}
            onClick={() => save('/deliveries/' + d.id + '/' + d.phase + '/retry')}>{zh ? '重试' : 'Retry'}</button>}
        </li>)}
      </ul>
    </>
  );
}
