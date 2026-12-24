import { useState } from 'react';

function lastMonth() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

function endpoint(path, channel, period) {
  return `/api/v1/admin/supplier-closings${path}?${new URLSearchParams({ channel, period })}`;
}

async function read(res) {
  const body = await res.json();
  if (!res.ok || body.code !== 0) throw new Error(body.error || body.message || `HTTP ${res.status}`);
  return body.data;
}

export function saveClosing(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function submitClosing(adminFetch, channel, period, revision, action, file) {
  if (file) {
    const body = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    return read(await adminFetch(`${endpoint('/import', channel, period)}&revision=${revision}`, {
      method: 'POST', headers: { 'Content-Type': 'text/csv' }, body,
    }));
  }
  return read(await adminFetch(endpoint('/actions', channel, period), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...action, revision }),
  }));
}

export default function useSupplierClosing(adminFetch, isZh) {
  const [channel, changeChannel] = useState('');
  const [period, changePeriod] = useState(lastMonth);
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action, target, file) {
    if (busy) return false;
    setBusy(true);
    setError('');
    const month = target || period;
    const get = async () => read(await adminFetch(endpoint('', channel, month)));
    try {
      if (action === 'download') {
        const res = await adminFetch(endpoint('/export', channel, period));
        if (!res.ok) await read(res);
        saveClosing(await res.blob(), `supplier-closing-${period}.csv`);
        return true;
      }
      if (action) {
        if (target && month <= period) throw new Error(isZh ? '请选择后续月份' : 'Choose a later month');
        if (file?.size > 2097152) throw new Error(isZh ? '文件超过 2 MiB' : 'File exceeds 2 MiB');
        const revision = target ? (await get()).revision : sheet.revision;
        await submitClosing(adminFetch, channel, month, revision, target ? { ...action, source: period } : action, file);
      }
      const updated = await get();
      setSheet(updated);
      changePeriod(month);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function reset(setter, value) {
    setter(value);
    setError('');
    setSheet(null);
  }
  return {
    channel, period, sheet, busy, error, run,
    setChannel: (value) => reset(changeChannel, value),
    setPeriod: (value) => reset(changePeriod, value),
  };
}
