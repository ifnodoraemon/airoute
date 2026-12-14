import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import DashboardTrend from './DashboardTrend';
import DashboardView from './DashboardView';
import {
  buildChartSvgData,
  computeMaxMetricVal,
} from '../lib/dashboardTrendMetrics';

const baseTime = new Date('2026-12-08T14:00:00Z').getTime();

function makeBuckets(specs) {
  return specs.map((spec, idx) => ({
    label: `1${idx}:00`,
    timestamp: baseTime - (specs.length - 1 - idx) * 3600 * 1000,
    requests: 0,
    tokens: 0,
    errors: 0,
    avgTtft: 0,
    costs: 0,
    rpm: 0,
    tpm: 0,
    ...spec,
  }));
}

function StatefulTrend({ buckets, initialMetric = 'requests', percentiles = {}, timeframe = '24h' }) {
  const [chartMetric, setChartMetric] = useState(initialMetric);
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState(null);
  const [tf, setTf] = useState(timeframe);
  const { rawMax, scaleMax, hasData } = computeMaxMetricVal(buckets, chartMetric, percentiles);
  const chartSvgData = buildChartSvgData(buckets, chartMetric, scaleMax, hasData);
  const fmtPct = (v) => (typeof v === 'number' && v > 0 ? `${v}ms` : '无样本');

  return (
    <DashboardTrend
      chartMetric={chartMetric}
      chartSvgData={chartSvgData}
      fmtPct={fmtPct}
      hasMetricData={hasData}
      hoveredBucketIdx={hoveredBucketIdx}
      isZh
      maxMetricVal={scaleMax}
      percentiles={percentiles}
      rawMaxMetricVal={rawMax}
      setChartMetric={setChartMetric}
      setHoveredBucketIdx={setHoveredBucketIdx}
      setTimeframe={setTf}
      slaAvailability="99.95"
      timeBuckets={buckets}
      timeframe={tf}
    />
  );
}

function makeDashboardFetch(payloadByTimeframe) {
  return vi.fn(async (url) => {
    const u = String(url);
    if (u.startsWith('/api/v1/admin/stats/timeseries')) {
      const match = u.match(/timeframe=([^&]+)/);
      const tf = match ? match[1] : '24h';
      return { ok: true, status: 200, json: async () => ({ code: 0, data: payloadByTimeframe[tf] }) };
    }
    if (u.startsWith('/api/v1/admin/stats/live')) {
      return { ok: true, status: 200, json: async () => ({ code: 0, data: { active_requests: 0, active_streams: 0, idle_seconds: 10 } }) };
    }
    return { ok: true, status: 200, json: async () => ({ code: 0, data: [] }) };
  });
}

describe('DashboardTrend', () => {
  it('scales sub-unit cost values proportionally and shows cost in inspector', () => {
    const buckets = makeBuckets([
      { requests: 2, costs: 0.01 },
      { requests: 5, costs: 0.05 },
    ]);
    render(<StatefulTrend buckets={buckets} initialMetric="cost" />);

    expect(screen.getByTestId('trend-bar-0').style.height).toBe('20%');
    expect(screen.getByTestId('trend-bar-1').style.height).toBe('100%');

    const barButtons = screen.getAllByRole('button', { name: /: .*费用$/ });
    fireEvent.focus(barButtons[1]);
    expect(screen.getByRole('status')).toHaveTextContent('¥0.0500');
  });

  it('aligns SVG polyline vertices to bucket bar centers and hides line when empty', () => {
    const twelve = makeBuckets(Array.from({ length: 12 }, (_, i) => ({ requests: i + 1 })));
    const { pointsArr } = buildChartSvgData(twelve, 'requests', 12, true);
    expect(pointsArr[0].x).toBe(41.67);
    expect(pointsArr[11].x).toBe(958.33);
    expect(pointsArr[11].y).toBe(0);
    expect(pointsArr[5].y).toBe(50);

    const zeroBuckets = makeBuckets([{ requests: 0 }, { requests: 0 }]);
    const { container } = render(<StatefulTrend buckets={zeroBuckets} initialMetric="requests" />);
    expect(container.querySelector('polyline')).toBeNull();
    expect(screen.getByText('当前时间窗暂无该项指标数据')).toBeInTheDocument();
  });

  it('keeps details on click after hover and supports a single tab stop with boundary keys', () => {
    const buckets = makeBuckets([{ requests: 1 }, { requests: 200 }, { requests: 300 }]);
    render(<StatefulTrend buckets={buckets} />);
    const bars = screen.getAllByRole('button', { name: /: .*请求量$/ });
    expect(bars.map((bar) => bar.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.mouseEnter(bars[1]);
    fireEvent.focus(bars[1]);
    fireEvent.click(bars[1]);
    expect(screen.getByRole('status')).toHaveTextContent('请求: 200');
    fireEvent.keyDown(bars[1], { key: 'End' });
    expect(bars[2]).toHaveFocus();
    fireEvent.keyDown(bars[2], { key: 'Home' });
    expect(bars[0]).toHaveFocus();
    fireEvent.keyDown(bars[0], { key: 'Escape' });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('窗口汇总 (24h)')).toBeInTheDocument();
  });

  it('supports aria-pressed, keyboard focus/arrows, error cap and latency watermarks', () => {
    const buckets = makeBuckets([
      { requests: 10, errors: 2, avgTtft: 400 },
      { requests: 20, errors: 0, avgTtft: 1500 },
    ]);
    const percentiles = { p50: 420, p90: 1400, p99: 3200, sampled: 25, total: 25 };
    render(<StatefulTrend buckets={buckets} initialMetric="requests" percentiles={percentiles} />);

    expect(screen.getByRole('button', { name: '请求量' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('trend-bar-errcap-0')).toBeInTheDocument();
    expect(screen.queryByTestId('trend-bar-errcap-1')).not.toBeInTheDocument();

    const bars = screen.getAllByRole('button', { name: /: .*请求量$/ });
    fireEvent.focus(bars[0]);
    expect(screen.getByRole('status')).toHaveTextContent('错误: 2');
    fireEvent.keyDown(bars[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(bars[1]);

    fireEvent.click(screen.getByRole('button', { name: '首字延迟' }));
    expect(screen.getByText('P50 420ms')).toBeInTheDocument();
    expect(screen.getByText('P90 1400ms')).toBeInTheDocument();
  });

  it('applies amber and rose semantic tones when P99 breaches thresholds', () => {
    const buckets = makeBuckets([{ requests: 5, avgTtft: 300 }]);
    const { rerender } = render(
      <StatefulTrend buckets={buckets} percentiles={{ p50: 200, p90: 800, p99: 3200, sampled: 12, total: 12 }} />
    );
    const p99Amber = within(screen.getByText('P99 极端长尾').closest('div')).getByText('3200ms');
    expect(p99Amber.className).toContain('text-amber-600');

    rerender(
      <StatefulTrend buckets={buckets} percentiles={{ p50: 200, p90: 800, p99: 6000, sampled: 12, total: 12 }} />
    );
    const p99Rose = within(screen.getByText('P99 极端长尾').closest('div')).getByText('6000ms');
    expect(p99Rose.className).toContain('text-rose-600');
  });

  it('updates window-scoped SLA on timeframe change without re-fetching logs', async () => {
    const adminFetch = makeDashboardFetch({
      '24h': {
        timeframe: '24h',
        buckets: makeBuckets([{ requests: 100, errors: 5 }]),
        percentiles: { p50: 180, p90: 420, p99: 900, sampled: 100, total: 100 },
        attention: { total_requests: 100, failed_requests: 5, rate_limited_requests: 0, error_count_by_code: {} },
      },
      '1h': {
        timeframe: '1h',
        buckets: makeBuckets([{ requests: 20, errors: 0 }]),
        percentiles: { p50: 120, p90: 240, p99: 350, sampled: 20, total: 20 },
        attention: { total_requests: 20, failed_requests: 0, rate_limited_requests: 0, error_count_by_code: {} },
      },
      '7d': {
        timeframe: '7d',
        buckets: makeBuckets([{ requests: 500, errors: 1 }]),
        percentiles: { p50: 150, p90: 380, p99: 780, sampled: 500, total: 500 },
        attention: { total_requests: 500, failed_requests: 1, rate_limited_requests: 0, error_count_by_code: {} },
      },
    });

    render(
      <DashboardView
        stats={{ total_requests: 1000, success_requests: 900, client_error_requests: 50, server_error_requests: 50 }}
        channels={[]}
        logs={[]}
        adminUser={{ username: 'root', role: 'admin' }}
        adminFetch={adminFetch}
        lang="zh"
      />
    );

    const slaCard = () => screen.getByText('服务可用率 (SLA)').closest('div');
    await waitFor(() => expect(within(slaCard()).getByText('95.00%')).toBeInTheDocument());
    expect(within(slaCard()).getByText('5 次异常')).toBeInTheDocument();

    const logsBefore = adminFetch.mock.calls.filter(([u]) => String(u).startsWith('/api/v1/admin/logs')).length;

    fireEvent.click(screen.getByRole('button', { name: '1h' }));
    await waitFor(() => expect(within(slaCard()).getByText('100.00%')).toBeInTheDocument());
    expect(within(slaCard()).getByText('0 次异常')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '7d' }));
    await waitFor(() => expect(within(slaCard()).getByText('99.80%')).toBeInTheDocument());

    const logsAfter = adminFetch.mock.calls.filter(([u]) => String(u).startsWith('/api/v1/admin/logs')).length;
    expect(logsAfter).toBe(logsBefore);
  });
});
