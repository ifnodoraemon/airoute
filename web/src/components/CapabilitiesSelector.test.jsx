import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CapabilitiesSelector from './CapabilitiesSelector';

const INGRESS_IDS = [
  'openai_chat', 'openai_response', 'anthropic_messages',
  'images', 'audio_speech', 'audio_transcription', 'embeddings', 'rerank', 'videos',
];
const ALL_IDS = [...INGRESS_IDS, 'anthropic_native'];
const CHAT_IDS = ['openai_chat', 'openai_response', 'anthropic_messages'];

function setup(props = {}) {
  const handlers = { onToggle: vi.fn(), onSetProtocols: vi.fn() };
  const utils = render(
    <CapabilitiesSelector protocols={[]} lang="zh" {...handlers} {...props} />
  );
  return { ...utils, ...handlers };
}

describe('CapabilitiesSelector', () => {
  it('renders ingress endpoints separately from upstream wire markers', () => {
    setup();

    expect(screen.getByText('/v1/chat/completions')).toBeInTheDocument();
    expect(screen.getByText('/v1/responses')).toBeInTheDocument();
    expect(screen.getByText('/v1/embeddings')).toBeInTheDocument();
    expect(screen.getByText('/v1/videos/generations')).toBeInTheDocument();
    expect(screen.getByText('上游线协议标记')).toBeInTheDocument();
    expect(screen.getByText('upstream-native')).toBeInTheDocument();
  });

  it('counts selected ingress protocols out of nine', () => {
    setup({ protocols: ['openai_chat', 'images', 'anthropic_native'] });

    expect(screen.getByText('协议能力 (2/9)')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();
  });

  it('counts zero when nothing is selected', () => {
    setup();

    expect(screen.getByText('协议能力 (0/9)')).toBeInTheDocument();
  });

  it('reports the toggle for the capability that was clicked', () => {
    const { onToggle } = setup();

    fireEvent.click(screen.getByText('/v1/rerank'));

    expect(onToggle).toHaveBeenCalledWith('rerank');
  });

  it('selects all ingress endpoints while preserving existing wire markers', () => {
    const { onSetProtocols } = setup({ protocols: ['anthropic_native'] });

    fireEvent.click(screen.getByRole('button', { name: '全选' }));

    expect(onSetProtocols).toHaveBeenCalledTimes(1);
    const sent = onSetProtocols.mock.calls[0][0];
    expect([...sent].sort()).toEqual([...ALL_IDS].sort());
  });

  it('does not auto-enable opt-in wire markers on select all', () => {
    const { onSetProtocols } = setup();

    fireEvent.click(screen.getByRole('button', { name: '全选' }));

    const sent = onSetProtocols.mock.calls[0][0];
    expect([...sent].sort()).toEqual([...INGRESS_IDS].sort());
  });

  it('selects chat ingress protocols while preserving wire markers', () => {
    const { onSetProtocols } = setup({ protocols: ['anthropic_native'] });

    fireEvent.click(screen.getByRole('button', { name: '仅对话' }));

    const sent = onSetProtocols.mock.calls[0][0];
    expect([...sent].sort()).toEqual([...CHAT_IDS, 'anthropic_native'].sort());
  });

  it('clears all known ingress protocols and wire markers', () => {
    const { onSetProtocols } = setup({ protocols: ALL_IDS });

    fireEvent.click(screen.getByRole('button', { name: '清空' }));

    expect(onSetProtocols).toHaveBeenCalledWith([]);
  });

  it('marks only the selected capabilities as pressed', () => {
    setup({ protocols: ['images'] });

    const pressed = screen.getAllByRole('button', { pressed: true });
    expect(pressed).toHaveLength(1);
  });

  it('offers the Anthropic-native marker with zh and en labels', () => {
    const { rerender, onToggle } = setup({ lang: 'zh' });
    expect(screen.getByText('Anthropic 原生')).toBeInTheDocument();

    rerender(<CapabilitiesSelector protocols={[]} lang="en" onToggle={onToggle} onSetProtocols={vi.fn()} />);
    expect(screen.getByText('Anthropic Native')).toBeInTheDocument();
    expect(screen.getByText('Upstream Wire Markers')).toBeInTheDocument();
  });

  it('keeps unknown protocol ids when using bulk actions', () => {
    const { onSetProtocols } = setup({ protocols: ['openai_chat', 'future_protocol'] });

    fireEvent.click(screen.getByRole('button', { name: '全选' }));
    expect(onSetProtocols.mock.calls[0][0]).toContain('future_protocol');

    fireEvent.click(screen.getByRole('button', { name: '仅对话' }));
    expect(onSetProtocols.mock.calls[1][0]).toContain('future_protocol');

    fireEvent.click(screen.getByRole('button', { name: '清空' }));
    expect(onSetProtocols.mock.calls[2][0]).toEqual(['future_protocol']);
  });

  it('renders English labels when asked', () => {
    setup({ lang: 'en', protocols: ['openai_chat'] });

    expect(screen.getByText('Protocol Capabilities (1/9)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select All' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chat Only' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
  });
});
