import { describe, expect, it } from 'vitest';
import { getLandingSnippets } from './landingSnippets';

describe('landing code examples', () => {
  it('uses evergreen vendor identifiers without dated version numbers and keeps English free of Chinese', () => {
    const en = getLandingSnippets('https://gateway.example', false);
    const zh = getLandingSnippets('https://gateway.example', true);
    for (const key of Object.keys(en)) {
      expect(en[key]).not.toMatch(/\p{Script=Han}/u);
      expect(zh[key]).toMatch(/\p{Script=Han}/u);
      expect(en[key]).not.toMatch(/gpt-4\.1|gemini-2\.5-pro|deepseek-r1|cogvideox-5b|claude-sonnet-5-5/);
    }
    expect(en.python).toContain('model="openai/gpt-chat"');
    expect(en.claude).toContain('model="anthropic/claude-sonnet"');
    expect(en.multimodal).toContain('https://gateway.example/v1/images/generations');
  });

  it('auto-populates live operational models from public status when available', () => {
    const liveModels = [
      { model: 'degraded-model', modality: 'chat', status: 'degraded' },
      { model: 'deepseek-v4.1-flash', modality: 'chat', status: 'operational' },
      { model: 'flux-pro-live', modality: 'images', status: 'operational' },
      { model: '中文渠道/test-model', modality: 'audio', status: 'operational' },
    ];
    const en = getLandingSnippets('https://gateway.example', false, liveModels);
    expect(en.python).toContain('model="deepseek-v4.1-flash"');
    expect(en.curl).toContain('"model": "deepseek-v4.1-flash"');
    expect(en.claude).toContain('model="deepseek-v4.1-flash"');
    expect(en.multimodal).toContain('"model": "flux-pro-live"');
    expect(en.multimodal).toContain('model="openai/audio-transcribe"');
    expect(en.multimodal).not.toMatch(/\p{Script=Han}/u);
  });
});
