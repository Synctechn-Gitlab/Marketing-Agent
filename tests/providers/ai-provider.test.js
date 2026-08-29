import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getAIProvider } from '../../src/lib/providers/ai';
import { GeminiProvider } from '../../src/lib/providers/ai/gemini';

vi.mock('../../src/lib/providers/ai/gemini', () => ({
  GeminiProvider: {
    validate: vi.fn(),
    generate: vi.fn().mockResolvedValue({ text: 'Mocked response', metadata: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } })
  }
}));

describe('AI Provider Factory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults to Gemini provider when AI_PROVIDER is not set', () => {
    delete process.env.AI_PROVIDER;
    const provider = getAIProvider();
    expect(provider).toBe(GeminiProvider);
  });

  it('resolves Gemini provider when AI_PROVIDER=gemini', () => {
    process.env.AI_PROVIDER = 'gemini';
    const provider = getAIProvider();
    expect(provider).toBe(GeminiProvider);
  });

  it('resolves Gemini provider case-insensitively', () => {
    process.env.AI_PROVIDER = 'GeMiNi';
    const provider = getAIProvider();
    expect(provider).toBe(GeminiProvider);
  });

  it('throws an error for an unsupported provider', () => {
    process.env.AI_PROVIDER = 'unsupported_ai';
    expect(() => getAIProvider()).toThrow('Unsupported AI_PROVIDER: unsupported_ai');
  });

  it('provider generate operation delegates to the underlying implementation', async () => {
    process.env.AI_PROVIDER = 'gemini';
    const provider = getAIProvider();
    const result = await provider.generate('Test prompt', { temperature: 0.5 });
    
    expect(provider.generate).toHaveBeenCalledWith('Test prompt', { temperature: 0.5 });
    expect(result).toEqual({ text: 'Mocked response', metadata: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } });
  });
});
