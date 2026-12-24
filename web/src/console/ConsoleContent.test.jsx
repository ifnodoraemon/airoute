import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ConsoleContent from './ConsoleContent';

const mockUseConsoleContext = vi.fn();

vi.mock('./ConsoleContext', () => ({
  useConsoleContext: () => mockUseConsoleContext(),
}));

vi.mock('./consoleComponents', () => ({
  ChannelsView: () => <div>channels-view</div>,
  DocsView: () => <div>docs-view</div>,
  InfraHealthPanel: () => <div>infra-view</div>,
  KeysView: () => <div>keys-view</div>,
  LogsView: () => <div>logs-view</div>,
  McpIntegrationView: () => <div>mcp-view</div>,
  ModelRoutesManager: () => <div>models-view</div>,
  MyUsageView: () => <div>my-usage-view</div>,
  NotificationCenterView: () => <div>notifications-view</div>,
  PlaygroundView: () => <div>playground-view</div>,
  PricingManager: () => <div>pricing-view</div>,
  SkillHubView: () => <div>skills-view</div>,
  SupplierReconciliationView: () => <div>reconciliation-view</div>,
  UserManagementView: () => <div>users-view</div>,
  ViewLoader: () => <div>loading-view</div>,
  WalletManagementView: () => <div>wallet-view</div>,
}));

vi.mock('./ConsoleDashboard', () => ({
  default: () => <div>admin-dashboard-view</div>,
}));

describe('ConsoleContent role guard', () => {
  it('falls back non-admin deep links on admin tabs to dashboard', async () => {
    const setCurrentTab = vi.fn();
    mockUseConsoleContext.mockReturnValue({
      adminUser: { role: 'user' },
      currentTab: 'infra',
      lang: 'en',
      setCurrentTab,
      showToast: vi.fn(),
    });

    render(<ConsoleContent />);

    expect(screen.queryByText('infra-view')).not.toBeInTheDocument();
    expect(screen.getByText('my-usage-view')).toBeInTheDocument();
    await waitFor(() => {
      expect(setCurrentTab).toHaveBeenCalledWith('dashboard');
    });
  });

  it('allows admin users to open admin-only tabs', () => {
    const setCurrentTab = vi.fn();
    mockUseConsoleContext.mockReturnValue({
      adminUser: { role: 'admin' },
      currentTab: 'infra',
      lang: 'en',
      setCurrentTab,
      showToast: vi.fn(),
    });

    render(<ConsoleContent />);

    expect(screen.getByText('infra-view')).toBeInTheDocument();
    expect(setCurrentTab).not.toHaveBeenCalled();
  });
});
