import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import usePlaygroundRequests from './usePlaygroundRequests';

function makeProps(overrides = {}) {
  return {
    abortRef: { current: null },
    arenaModelB: '',
    chatInput: '',
    copyToClipboard: vi.fn(),
    embedInput: "hello 'world'\nline two",
    embedModel: 'text-embedding-3-small',
    imgModel: 'gpt-image-1',
    imgPrompt: 'cat',
    imgQuality: 'standard',
    imgSize: '1024x1024',
    isZh: false,
    maxTokens: '',
    messages: [],
    playModality: 'embeddings',
    playMode: 'single',
    playModel: 'gpt-4o',
    playStream: false,
    rerankDocs: "doc one\ndoc 'two'",
    rerankModel: 'bge-reranker',
    rerankQuery: "what's up",
    selectedKeyObj: { tenant_id: 'acme' },
    setPlayStopped: vi.fn(),
    systemPrompt: '',
    temperature: 0.7,
    thinkingByModel: {},
    thinkingCapabilities: {},
    ttsInput: 'hi',
    ttsModel: 'tts-1',
    ttsSpeed: 1,
    ttsVoice: 'alloy',
    videoModel: 'sora-1',
    videoPrompt: "ocean's wave",
    ...overrides,
  };
}

describe('usePlaygroundRequests cURL export', () => {
  it('supports embeddings cURL with shell-escaped single quotes', () => {
    const props = makeProps({ playModality: 'embeddings' });
    const { result } = renderHook(() => usePlaygroundRequests(props));

    expect(result.current.getCurlUnsupportedReason()).toBe('');
    result.current.handleCopyCurl();

    expect(props.copyToClipboard).toHaveBeenCalledTimes(1);
    const [cmd, label] = props.copyToClipboard.mock.calls[0];
    expect(label).toBe('cURL');
    expect(cmd).toContain('/v1/embeddings');
    expect(cmd).toContain('# tenant: acme');
    expect(cmd).toContain("hello '\\''world'\\''");
  });

  it('supports rerank cURL export', () => {
    const props = makeProps({ playModality: 'rerank' });
    const { result } = renderHook(() => usePlaygroundRequests(props));

    expect(result.current.getCurlUnsupportedReason()).toBe('');
    result.current.handleCopyCurl();

    const [cmd] = props.copyToClipboard.mock.calls[0];
    expect(cmd).toContain('/v1/rerank');
    expect(cmd).toContain("what'\\''s up");
    expect(cmd).toContain("doc '\\''two'\\''");
  });

  it('supports videos cURL export', () => {
    const props = makeProps({ playModality: 'videos' });
    const { result } = renderHook(() => usePlaygroundRequests(props));

    expect(result.current.getCurlUnsupportedReason()).toBe('');
    result.current.handleCopyCurl();

    const [cmd] = props.copyToClipboard.mock.calls[0];
    expect(cmd).toContain('/v1/videos/generations');
    expect(cmd).toContain("ocean'\\''s wave");
  });

  it('exports audio_transcription multipart modality', () => {
    const props = makeProps({ playModality: 'audio_transcription', sttModel: 'whisper-1', sttLanguage: ' zh ' });
    const { result } = renderHook(() => usePlaygroundRequests(props));

    expect(result.current.getCurlUnsupportedReason()).toBe('');
    result.current.handleCopyCurl();
    const [cmd] = props.copyToClipboard.mock.calls[0];
    expect(cmd).toContain('/v1/audio/transcriptions');
    expect(cmd).toContain("file=@/path/to/audio.mp3");
    expect(cmd).toContain("model=whisper-1");
    expect(cmd).toContain("language=zh");
    expect(cmd).not.toContain('Content-Type');
  });
});
