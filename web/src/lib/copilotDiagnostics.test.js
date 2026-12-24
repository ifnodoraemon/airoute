import { describe, expect, it } from 'vitest';
import {
  DIAGNOSTIC_DISPATCH,
  buildHarnessSystemPrompt,
  deriveActionsFromContent,
  matchDiagnosticIntent,
} from './copilotDiagnostics';

const SAMPLE_RESULTS = {
  pricing: {
    pricing_consistency: {
      evaluation: 'OK',
      unpriced_routes_count: 1,
      unpriced_routes_sample: ['gpt-4o'],
      unrouted_prices_count: 0,
      unrouted_prices_sample: [],
    },
  },
  health: {
    cluster_summary: {
      health_score: 96,
      total_channels: 4,
      active_channels: 3,
      tripped_channels: 1,
      mounted_models_count: 12,
      ha_status: 'degraded',
    },
    performance_metrics: {
      avg_ttft_ms: null,
      cache_hit_rate: '42%',
      currency: '¥',
      total_cost: 12.5,
    },
  },
  routing: {
    spof_vulnerable_count: 1,
    spof_vulnerabilities: [{ model: 'claude-3-5-sonnet', primary_channel: 'anthropic-main' }],
  },
  client: {
    cursor: { base_url: 'https://gw/v1', api_key: 'sk-...', model: 'gpt-4o' },
    claude_code: { bash_env: 'export ANTHROPIC_BASE_URL=https://gw' },
    python: { code_snippet: 'print("ok")' },
  },
  errors: {
    total_error_count: 2,
    status_code_distribution: { 502: 2 },
    error_samples: [{ status_code: 502, model: 'gpt-4o', channel: 'openai', error_message: 'bad gateway' }],
    common_rca_patterns: ['upstream timeout'],
  },
  default: {},
};

describe('copilotDiagnostics', () => {
  it('routes intents across all 6 branches', () => {
    expect(matchDiagnosticIntent('pricing audit')).toBe('pricing');
    expect(matchDiagnosticIntent('cluster health')).toBe('health');
    expect(matchDiagnosticIntent('spof topology')).toBe('routing');
    expect(matchDiagnosticIntent('cursor setup')).toBe('client');
    expect(matchDiagnosticIntent('502 error log')).toBe('errors');
    expect(matchDiagnosticIntent('hello there')).toBe('default');
  });

  it('formats all 6 branches in both Chinese and English', () => {
    for (const [key, handler] of Object.entries(DIAGNOSTIC_DISPATCH)) {
      const zh = handler.format(SAMPLE_RESULTS[key], true, 'test');
      const en = handler.format(SAMPLE_RESULTS[key], false, 'test');
      expect(zh).toMatch(/[\u4e00-\u9fa5]/);
      expect(en).not.toMatch(/### (模型|Airoute 网关集群|现代 AI|近期异常|Airoute 智能网关)/);
      expect(en.length).toBeGreaterThan(40);
    }
    expect(DIAGNOSTIC_DISPATCH.health.format(SAMPLE_RESULTS.health, false, 'test')).toContain('n/a');
    expect(DIAGNOSTIC_DISPATCH.health.format(SAMPLE_RESULTS.health, true, 'test')).toContain('无样本');
  });

  it('returns bilingual prompts and caps derived actions to 3', () => {
    expect(buildHarnessSystemPrompt(true)).toContain('工具调用准则');
    expect(buildHarnessSystemPrompt(false)).toContain('Autonomous Tool Execution');
    const actions = deriveActionsFromContent('channel route error log playground mcp', false);
    expect(actions).toHaveLength(3);
  });
});
