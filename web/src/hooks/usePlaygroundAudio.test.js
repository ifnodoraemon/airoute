import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import usePlaygroundState from './usePlaygroundState';
import usePlaygroundMedia from './usePlaygroundMedia';
import { consoleFetch } from '../api/console';

vi.mock('../api/console', () => ({ consoleFetch: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it('releases each speech URL when cleared, replaced or unmounted', () => {
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { revokeObjectURL });
  const { result, unmount } = renderHook(() => usePlaygroundState({
    chatModels: [], imgModels: [], ttsModels: [], sttModels: [], videoModels: [],
    embedModels: [], rerankModels: [], setPlayModel: vi.fn(), setArenaModelB: vi.fn(),
    setPlayModality: vi.fn(),
  }));
  act(() => result.current.setTtsAudioUrl('blob:first'));
  act(() => result.current.setTtsAudioUrl(null));
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:first');
  act(() => result.current.setTtsAudioUrl('blob:second'));
  act(() => result.current.setTtsAudioUrl('blob:last'));
  unmount();
  expect(revokeObjectURL.mock.calls.flat()).toEqual(['blob:first', 'blob:second', 'blob:last']);
});

it('does not allocate an audio URL if cancelled while reading the response', async () => {
  const createObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL });
  const abortRef = { current: null };
  consoleFetch.mockResolvedValueOnce({
    ok: true,
    blob: async () => { abortRef.current.abort(); return new Blob(); },
  });
  const { result } = renderHook(() => usePlaygroundMedia({
    abortRef, resolveCallCredentials: () => ({ keyId: 1 }), buildHeaders: () => ({}),
    buildTtsRequest: () => ({ path: '/v1/audio/speech' }), setTtsAudioUrl: vi.fn(),
    setPlayLoading: vi.fn(), setPlayStopped: vi.fn(), setPlayDurationMs: vi.fn(),
    isAbortError: (error) => error.name === 'AbortError',
  }));
  await result.current.handleGenerateTTS();
  expect(consoleFetch).toHaveBeenCalledOnce();
  expect(createObjectURL).not.toHaveBeenCalled();
});
