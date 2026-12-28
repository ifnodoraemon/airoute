import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MyUsageTrend from './MyUsageTrend';

describe('MyUsageTrend', () => {
  it('shows scoped traffic, failures and a forecast based on measured spend', async () => {
    const adminFetch = vi.fn(async () => ({ ok: true, json: async () => ({ code: 0, data: { requests: { total: 7, failed: 2 }, cost: { total: '2' }, start_time: '2026-01-01T11:00:00Z', end_time: '2026-01-01T13:00:00Z', buckets: [{ label: '2026-01-01T12:00:00Z', requests: { total: 7 } }] } }) }));
    render(<MyUsageTrend adminFetch={adminFetch} balance={10} isZh />);
    expect(await screen.findByText('7 次调用 · 2 次失败')).toBeInTheDocument();
    expect(screen.getByText(/余额约可用 5.0 天/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '每时段调用量' })).toBeInTheDocument();
    expect(screen.getByText('11:00 UTC: 0')).toBeInTheDocument();
    expect(screen.getByText('12:00 UTC: 7')).toBeInTheDocument();
    expect(adminFetch).toHaveBeenCalledWith('/api/v1/user/usage?interval=hour');
  });

  it('keeps a failed load retryable and avoids a forecast with no spend', async () => {
    const adminFetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { message: 'unavailable' } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ code: 0, data: { requests: { total: 0, failed: 0 }, cost: { total: 0 } } }) });
    render(<MyUsageTrend adminFetch={adminFetch} balance={10} isZh={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('0 requests · 0 failures')).toBeInTheDocument();
    expect(screen.queryByText(/balance covers/)).not.toBeInTheDocument();
  });
});
