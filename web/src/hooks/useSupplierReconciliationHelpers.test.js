import { describe, it, expect } from 'vitest';
import { getTimeRangeDates, getUncachedPromptTokens } from './useSupplierReconciliationHelpers';

describe('getTimeRangeDates', () => {
  it('emits UTC instants so the server cannot shift the window by the browser offset', () => {
    const { start, end } = getTimeRangeDates('today');
    // Both bounds must be unambiguous ISO instants with a Z suffix.
    expect(start).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(end).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(new Date(start).getTime()).toBeLessThanOrEqual(new Date(end).getTime());
  });

  it('treats zone-less custom bounds as browser-local time and sends UTC', () => {
    const { start, end } = getTimeRangeDates('custom', '2026-12-25 00:00:00', '2026-12-25 23:59:59');
    expect(start).toBe(new Date('2026-12-25 00:00:00').toISOString());
    expect(end).toBe(new Date('2026-12-25 23:59:59').toISOString());
  });

  it('leaves the all-time preset empty', () => {
    expect(getTimeRangeDates('all')).toEqual({ start: '', end: '' });
  });
});

describe('getUncachedPromptTokens', () => {
  it('subtracts cached tokens from the prompt count', () => {
    expect(getUncachedPromptTokens({ prompt_tokens: 100, cached_tokens: 40 })).toBe(60);
  });
});
