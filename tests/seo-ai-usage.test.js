import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.setConfig({ testTimeout: 15000 });
import { generateText } from '../src/lib/seo/ai-client';
import { prisma } from '../src/lib/prisma';
import { getAIProvider, getAIProviderForRequest, getAIProviderName } from '../src/lib/providers/ai/index.js';

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    aIUsage: {
      create: vi.fn()
    }
  }
}));

vi.mock('../src/lib/providers/ai/index.js', () => {
  return {
    getAIProvider: vi.fn(),
    getAIProviderForRequest: vi.fn(),
    getAIProviderName: vi.fn()
  };
});

describe('AI Usage Tracking', () => {
  let mockProvider;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AI_PROVIDER = 'gemini';
    
    mockProvider = {
      generate: vi.fn().mockResolvedValue({
        text: 'Mocked output',
        metadata: { inputTokens: 10, outputTokens: 20, totalTokens: 30 }
      })
    };
    
    getAIProvider.mockReturnValue(mockProvider);
    getAIProviderForRequest.mockReturnValue(mockProvider);
    getAIProviderName.mockReturnValue('gemini');
  });

  it('tracks successful usage with metadata', async () => {
    const text = await generateText('Prompt', { phase: 'phase1', operation: 'test' });
    
    expect(text).toBe('Mocked output');
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: {
        provider: 'gemini',
        model: 'gemini-3.6-flash',
        phase: 'phase1',
        operation: 'test',
        status: 'success',
        errorCode: null,
        inputTokens: 10,
        outputTokens: 20,
        totalTokens: 30
      }
    }));
  });

  it('tracks usage even if metadata is missing', async () => {
    mockProvider.generate.mockResolvedValueOnce({ text: 'Mocked output' }); // No metadata
    
    const text = await generateText('Prompt');
    
    expect(text).toBe('Mocked output');
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'success',
        inputTokens: null,
        outputTokens: null,
        totalTokens: null
      })
    }));
  });

  it('tracks 429 rate limit errors without crashing', async () => {
    const rateLimitError = new Error('Too many requests');
    rateLimitError.status = 429;
    mockProvider.generate.mockRejectedValue(rateLimitError);
    
    await expect(generateText('Prompt')).rejects.toThrow('Too many requests');
    
    // 3 times for gemini, 3 times for groq (fallback), 3 times for openrouter (fallback)
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(9);
    expect(prisma.aIUsage.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'rate_limit',
        errorCode: 'Error'
      })
    }));
  });

  it('tracks quota exceeded errors', async () => {
    const quotaError = new Error('Quota exceeded for project');
    mockProvider.generate.mockRejectedValue(quotaError);
    
    await expect(generateText('Prompt')).rejects.toThrow('Quota exceeded');
    
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(9);
    expect(prisma.aIUsage.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'quota_exceeded'
      })
    }));
  });

  it('tracks generic provider errors', async () => {
    const genericError = new Error('Internal Server Error');
    genericError.code = 'INTERNAL_ERROR';
    mockProvider.generate.mockRejectedValue(genericError);
    
    await expect(generateText('Prompt')).rejects.toThrow('Internal Server Error');
    
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(3);
    expect(prisma.aIUsage.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'failure',
        errorCode: 'INTERNAL_ERROR'
      })
    }));
  });

  it('does not break AI generation if tracking fails', async () => {
    // Tracking throws an error
    prisma.aIUsage.create.mockRejectedValue(new Error('DB Connection Failed'));
    
    // original generation should still succeed and return text
    const text = await generateText('Prompt');
    expect(text).toBe('Mocked output');
    
    // Ensure we tried to track it
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(1);
  });
});
