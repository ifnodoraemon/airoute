import { purchaseCsv } from '../hooks/useSupplierReconciliation';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SupplierReconciliationView from './SupplierReconciliationView';

// Reconciliation is where the numbers are compared against what a supplier billed,
// so the derivations matter: a wrong uncached-token count or a filter that hides a
// supplier both produce a report that looks fine and is wrong.

function jsonResponse(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function supplier(over = {}) {
  return {
    channel_id: 1,
    channel_name: 'openai-official',
    channel_type: 'openai',
    channel_status: 'active',
    base_url: 'https://api.openai.com',
    total_requests: 100,
    failed_requests: 0,
    total_cost: 12.5,
    models: [{ model: 'gpt-6', requests: 100 }],
    ...over,
  };
}

function report(over = {}) {
  return {
    summary: { prompt_tokens: 1000, completion_tokens: 500, cached_tokens: 200, total_cost: 12.5 },
    suppliers: [supplier()],
    ...over,
  };
}

function setup({ data = report(), ...props } = {}) {
  const adminFetch = vi.fn(async () => jsonResponse({ code: 0, data }));
  const handlers = {
    adminFetch,
    showToast: vi.fn(),
    onNavigateToLogs: vi.fn(),
  };
  const utils = render(
    <SupplierReconciliationView lang="zh" {...handlers} {...props} />
  );
  return { ...utils, adminFetch, ...handlers };
}

describe('SupplierReconciliationView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('renders without a report', () => {
    setup({ data: null });

    // No crash on the empty payload; the request is what matters.
    expect(document.body.textContent.length).toBeGreaterThan(0);
  });

  it('lists the suppliers it was given', async () => {
    setup();

    expect(await screen.findByText('openai-official')).toBeInTheDocument();
  });

  describe('uncached prompt tokens', () => {
    it('uses the value the gateway reported when it sent one', async () => {
      setup({
        data: report({
          summary: { prompt_tokens: 1000, cached_tokens: 200, uncached_prompt_tokens: 777 },
          suppliers: [supplier()],
        }),
      });

      await screen.findByText('openai-official');
      const panel = screen.getByText('未缓存输入 Token').closest('div').parentElement;
      expect(panel.textContent).toContain('777');
    });

    it('derives it when the gateway did not send one', async () => {
      setup({ data: report({ summary: { prompt_tokens: 1000, cached_tokens: 200 }, suppliers: [supplier()] }) });

      await screen.findByText('openai-official');
      // 1000 - 200.
      const panel = screen.getByText('未缓存输入 Token').closest('div').parentElement;
      expect(panel.textContent).toContain('800');
    });

    it('never reports a negative uncached count', async () => {
      // A cached count larger than the prompt count would otherwise render as a
      // negative number of tokens.
      setup({
        data: report({ summary: { prompt_tokens: 100, cached_tokens: 500 }, suppliers: [supplier()] }),
      });

      // Wait for the report to arrive first. Asserting on the absence of "-400"
      // before the data lands passes trivially: the panel still shows 0, so the
      // assertion is satisfied by the empty state and proves nothing.
      await screen.findByText('openai-official');

      const panel = screen.getByText('未缓存输入 Token').closest('div').parentElement;
      expect(panel.textContent).not.toContain('-400');
      expect(panel.textContent).toContain('0');
    });
  });

  describe('filtering', () => {
    const twoSuppliers = report({
      suppliers: [
        supplier({ channel_id: 1, channel_name: 'openai-official', channel_type: 'openai', total_requests: 100, failed_requests: 0 }),
        supplier({ channel_id: 2, channel_name: 'groq-fast', channel_type: 'groq', base_url: 'https://groq.com', total_requests: 0, failed_requests: 0, models: [{ model: 'llama-3', requests: 0 }] }),
      ],
    });

    it('shows both suppliers by default', async () => {
      setup({ data: twoSuppliers });

      expect(await screen.findByText('openai-official')).toBeInTheDocument();
      expect(screen.getByText('groq-fast')).toBeInTheDocument();
    });

    it('filters to suppliers with traffic', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByDisplayValue(/全部调用分布|All Traffic/), { target: { value: 'has_traffic' } });

      expect(screen.getByText('openai-official')).toBeInTheDocument();
      expect(screen.queryByText('groq-fast')).not.toBeInTheDocument();
    });

    it('filters to suppliers with no traffic', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByDisplayValue(/全部调用分布|All Traffic/), { target: { value: 'no_traffic' } });

      expect(screen.queryByText('openai-official')).not.toBeInTheDocument();
      expect(screen.getByText('groq-fast')).toBeInTheDocument();
    });

    it('searches the channel name', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByPlaceholderText(/渠道 \/ 引擎 \/ 端点 \/ 模型|Channel, engine, url/), { target: { value: 'groq' } });

      expect(screen.getByText('groq-fast')).toBeInTheDocument();
      expect(screen.queryByText('openai-official')).not.toBeInTheDocument();
    });

    it('searches the channel type', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByPlaceholderText(/渠道 \/ 引擎 \/ 端点 \/ 模型|Channel, engine, url/), { target: { value: 'groq' } });

      expect(screen.getByText('groq-fast')).toBeInTheDocument();
    });

    it('searches the model names', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByPlaceholderText(/渠道 \/ 引擎 \/ 端点 \/ 模型|Channel, engine, url/), { target: { value: 'llama-3' } });

      expect(screen.getByText('groq-fast')).toBeInTheDocument();
      expect(screen.queryByText('openai-official')).not.toBeInTheDocument();
    });

    it('searches the base URL', async () => {
      setup({ data: twoSuppliers });
      await screen.findByText('openai-official');

      fireEvent.change(screen.getByPlaceholderText(/渠道 \/ 引擎 \/ 端点 \/ 模型|Channel, engine, url/), { target: { value: 'groq.com' } });

      expect(screen.getByText('groq-fast')).toBeInTheDocument();
    });
  });

  it('offers every model it saw as a filter option', async () => {
    setup({
      data: report({
        suppliers: [
          supplier({ models: [{ model: 'gpt-6', requests: 1 }] }),
          supplier({ channel_id: 2, channel_name: 'groq-fast', models: [{ model: 'llama-3', requests: 1 }] }),
        ],
      }),
    });
    await screen.findByText('openai-official');

    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toContain('gpt-6');
    expect(options).toContain('llama-3');
  });

  it('renders in English when asked', async () => {
    setup({ lang: 'en' });

    await screen.findByText('openai-official');
    // The filter placeholder is bilingual and always visible.
    expect(screen.getByPlaceholderText(/Channel, engine, url/)).toBeInTheDocument();
  });
});

// A report request is driven by the time preset and the filters. Switching them
// quickly used to issue overlapping requests with no ordering guarantee, so the
// slower (older) response could replace the newer report and the table then showed
// one time window's totals under another window's selection.
describe('SupplierReconciliationView request ordering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('ignores a superseded response that resolves after the newer one', async () => {
    const stale = {};
    const stalePromise = new Promise((resolve) => { stale.resolve = resolve; });
    let call = 0;
    const adminFetch = vi.fn(async () => {
      call += 1;
      if (call === 1) return stalePromise;
      return jsonResponse({
        code: 0,
        data: report({ suppliers: [supplier({ channel_name: 'fresh-report' })] }),
      });
    });

    render(<SupplierReconciliationView adminFetch={adminFetch} showToast={vi.fn()} lang="zh" />);

    // First (slow) request is in flight; switch the preset to start a second one.
    fireEvent.click(screen.getByText('近7天'));
    expect(await screen.findByText('fresh-report')).toBeInTheDocument();
    expect(adminFetch).toHaveBeenCalledTimes(2);

    // The stale response arrives last: it must not replace the newer report.
    stale.resolve(jsonResponse({ code: 0, data: report({ suppliers: [supplier({ channel_name: 'stale-report' })] }) }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.queryByText('stale-report')).not.toBeInTheDocument();
    expect(screen.getByText('fresh-report')).toBeInTheDocument();
  });

  it('cancels the in-flight report when the view unmounts', async () => {
    const signals = [];
    let resolveRequest;
    const adminFetch = vi.fn((_url, options) => {
      signals.push(options?.signal);
      return new Promise((resolve) => { resolveRequest = resolve; });
    });
    const { unmount } = render(
      <SupplierReconciliationView adminFetch={adminFetch} showToast={vi.fn()} lang="zh" />,
    );

    // The report is still in the air when the operator leaves the view.
    expect(adminFetch).toHaveBeenCalledTimes(1);
    expect(signals[0].aborted).toBe(false);
    unmount();
    expect(signals[0].aborted).toBe(true);

    resolveRequest?.(jsonResponse({ code: 0, data: report() }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

it('separates currencies and identifies partial profit and estimated usage', async () => {
  setup({ data: report({ summary: {
    estimated_costs: { USD: 2, CNY: 1 }, estimated_profit: 3, comparable_revenue: 4,
    margin_percent: 75, estimated_requests: 7, missing_quotes: 2,
  } }) });
  expect(await screen.findByText('估算采购 USD 2')).toBeInTheDocument();
  expect(screen.getByText('估算毛利 CNY 3 (75%)')).toBeInTheDocument();
  expect(screen.getByText('缺报价或用量异常 2')).toBeInTheDocument();
  expect(screen.getByText('估算用量请求 7')).toBeInTheDocument();
});

it('keeps free costs, absent profit and estimated usage distinct in CSV', () => {
  const csv = purchaseCsv([supplier({ models: [{
    model: '=alias', upstream_model: 'a,b', total_requests: 4, success_requests: 3,
    estimated_requests: 2, purchase_currency: 'USD', estimated_cost: 0, estimated_profit: null,
  }] })]);
  expect(csv).toContain("'=alias,\"a,b\",4,3,2");
  expect(csv.endsWith(',USD,0,,')).toBe(true);
});

it('marks legacy usage without filling in current prices', async () => {
  setup({ data: report({ summary: { estimated_requests: 0, missing_snapshot_requests: 5 } }) });
  expect(await screen.findByText('缺历史快照请求 5')).toBeInTheDocument();
  const csv = purchaseCsv([supplier({ models: [
    { model: 'alias', quote_status: 'missing_snapshot' },
    { model: 'alias', upstream_model: 'actual', quote: { fixed_cost_units: 123 }, total_cost: 1, quote_status: 'priced' },
  ] })]);
  expect(csv).toContain('missing_snapshot,,,,,');
  expect(csv).toContain('123,1,priced');
});

it('opens supplier closing from reconciliation and scopes the statement to the selected month', async () => {
  const { adminFetch } = setup();
  await screen.findByText('openai-official');
  fireEvent.click(screen.getByText('供应商月结与关账'));
  fireEvent.change(screen.getByLabelText('结算渠道'), { target: { value: 'openai-official' } });
  fireEvent.change(screen.getByLabelText('账期'), { target: { value: '2025-04' } });
  adminFetch.mockResolvedValueOnce(jsonResponse({ code: 0, data: {
    channel: 'openai-official', period: '2025-04', revision: 0, rows: [], totals: {},
  } }));
  fireEvent.click(screen.getByText('查看月账单'));
  const importButton = await screen.findByRole('button', { name: '导入并核销' });
  const fileInput = screen.getByLabelText('供应商账单 CSV');
  expect(fileInput).toBeEnabled();
  expect(importButton).toBeDisabled();
  const file = new File(['period,channel,line_id,model,currency,amount\n2025-04,openai-official,1,gpt-6,USD,1'],
    'statement.csv', { type: 'text/csv' });
  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(importButton).toBeEnabled();
  expect(adminFetch).toHaveBeenLastCalledWith('/api/v1/admin/supplier-closings?channel=openai-official&period=2025-04');
});
