import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ReconciliationMetricsGrid from './ReconciliationMetricsGrid';

describe('ReconciliationMetricsGrid', () => {
  it('shows a 0% success rate as 0%, not 100%', () => {
    render(<ReconciliationMetricsGrid isZh summary={{ success_rate: 0, total_requests: 5 }} summaryUncachedPrompt={0} />);
    expect(screen.getByText('成功率 0%')).toBeInTheDocument();
  });

  it('treats an absent success rate as 100%', () => {
    render(<ReconciliationMetricsGrid isZh summary={{ total_requests: 0 }} summaryUncachedPrompt={0} />);
    expect(screen.getByText('成功率 100%')).toBeInTheDocument();
  });
});
