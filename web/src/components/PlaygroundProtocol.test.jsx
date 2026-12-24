import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PlaygroundView from './PlaygroundView';
import { consoleFetch } from '../api/console';
import { copyToClipboard } from '../utils/clipboard';

vi.mock('../utils/clipboard', () => ({ copyToClipboard: vi.fn(async () => true) }));
vi.mock('../api/console', () => ({ consoleFetch: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  consoleFetch.mockResolvedValue(new Response('{"result":"received"}'));
});

function open(label, model) {
  render(<PlaygroundView keys={[{ id: 7, allowed_models: [model] }]} models={['blocked', model]} />);
  fireEvent.click(screen.getByText(label));
}

it.each([
  ['内容审核', 'omni-moderation-latest', '/v1/moderations', { input: 'hello' }],
  ['Responses', 'gpt-4o', '/v1/responses', { input: 'hello', stream: false }],
  ['Messages', 'claude', '/v1/messages', { messages: [{ role: 'user', content: 'hello' }], max_tokens: 1024 }],
])('sends and copies %s', async (label, model, path, expected) => {
  open(label, model);
  fireEvent.change(screen.getByLabelText('输入文本'), { target: { value: 'hello' } });
  fireEvent.click(screen.getByText('发送请求'));
  await screen.findByText(/received/);
  const [url, key, options] = consoleFetch.mock.calls[0];
  expect([url, String(key)]).toEqual([path, '7']);
  expect(JSON.parse(options.body)).toEqual({ model, ...expected });
  fireEvent.click(screen.getByText('复制 cURL'));
  const [cmd] = copyToClipboard.mock.calls[0];
  expect(cmd).toContain(path);
  expect(cmd).toContain(options.body);
  expect(cmd).toContain('<YOUR_API_KEY>');
  if (label === 'Messages') {
    expect(options.headers['anthropic-version']).toBe('2023-06-01');
    expect(cmd).toContain('anthropic-version: 2023-06-01');
  }
});

it('uploads audio for translation and copies a local path placeholder', async () => {
  open('音频翻译', 'whisper-1');
  const file = new File(['data'], 'private.wav');
  fireEvent.change(screen.getByLabelText('音频文件'), { target: { files: [file] } });
  fireEvent.click(screen.getByText('发送请求'));
  await screen.findByText(/received/);
  const [url, , options] = consoleFetch.mock.calls[0];
  expect(url).toBe('/v1/audio/translations');
  expect(options.body.get('file')).toBe(file);
  expect(options.body.get('model')).toBe('whisper-1');
  expect(options.body.has('language')).toBe(false);
  fireEvent.click(screen.getByText('复制 cURL'));
  const [cmd] = copyToClipboard.mock.calls[0];
  expect(cmd).toContain(url);
  expect(cmd).toContain("file=@/path/to/audio.mp3");
  expect(cmd).not.toMatch(/private.wav|Content-Type/);
});
