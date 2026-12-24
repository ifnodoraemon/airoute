import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import useMcpProbe from './useMcpProbe';

function makeProps(overrides = {}) {
  return {
    getDefaultArgsForTool: () => '{}',
    getInitialToken: () => '',
    isZh: false,
    lastSentPayload: null,
    messagesUrl: "https://gw.example.com/mcp/messages?tag=a'b",
    probeMethod: 'tools/call',
    probeServer: { id: 'srv-1' },
    probeToken: "sk-test'$(id)",
    probeToolArgs: JSON.stringify({ text: "it's safe" }),
    probeToolName: 'airoute_data_redact',
    setLastSentPayload: vi.fn(),
    setProbeHttpStatus: vi.fn(),
    setProbeLatency: vi.fn(),
    setProbeMethod: vi.fn(),
    setProbeModalOpen: vi.fn(),
    setProbeResult: vi.fn(),
    setProbeRunning: vi.fn(),
    setProbeServer: vi.fn(),
    setProbeToken: vi.fn(),
    setProbeToolArgs: vi.fn(),
    setProbeToolName: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

describe('useMcpProbe cURL shell escaping', () => {
  it('escapes single quotes in url, auth header, and JSON body', () => {
    const { result } = renderHook(() => useMcpProbe(makeProps()));
    const cmd = result.current.getCurlRequestText();

    expect(cmd).toContain("'https://gw.example.com/mcp/messages?tag=a'\\''b'");
    expect(cmd).toContain("'Authorization: Bearer sk-test'\\''$(id)'");
    expect(cmd).toContain("it'\\''s safe");
    expect(cmd).not.toContain(`"Authorization: Bearer`);
  });
});
