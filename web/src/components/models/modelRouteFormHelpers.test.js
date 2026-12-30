import { describe, it, expect } from 'vitest';
import { buildRoutePayload } from './modelRouteFormHelpers';

function state(over = {}) {
  return {
    fallbackModel: '', thinkingPolicy: null, providers: [],
    promptPrice: '1', completionPrice: '2', cacheReadPrice: '0', fixedPrice: '0', currency: 'CNY',
    offPeakEnabled: false, ...over,
  };
}

describe('buildRoutePayload', () => {
  it('keeps the edited pricing group so another group is not overwritten', () => {
    const payload = buildRoutePayload(state(), 'm', { group_name: 'vip' });
    expect(payload.group_name).toBe('vip');
  });

  it('defaults the pricing group to default', () => {
    expect(buildRoutePayload(state(), 'm', null).group_name).toBe('default');
  });
});
