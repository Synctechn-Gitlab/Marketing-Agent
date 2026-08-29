import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateText } from '../src/lib/seo/ai-client.js';
import { checkCacheOrGenerate, getCachedResult } from '../src/lib/seo/ai-cache.js';
import { getAIProvider } from '../src/lib/providers/ai/index.js';
import { prisma } from '../src/lib/prisma.js';

let mockDb = {};

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    aICache: {
      findUnique: vi.fn().mockImplementation(async ({ where }) => mockDb[where.cacheKey] || null),
      upsert: vi.fn().mockImplementation(async ({ where, update, create }) => {
        const key = where.cacheKey;
        if (mockDb[key]) {
          mockDb[key] = { ...mockDb[key], ...update };
        } else {
          mockDb[key] = { ...create };
        }
        return mockDb[key];
      })
    },
    aIUsage: {
      create: vi.fn()
    }
  }
}));

const mockGeminiProvider = {
  generate: vi.fn()
};
const mockGroqProvider = {
  generate: vi.fn()
};
const mockOpenRouterProvider = {
  generate: vi.fn()
};

vi.mock('../src/lib/providers/ai/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getAIProvider: vi.fn().mockImplementation((providerName) => {
      if (providerName.toLowerCase() === 'groq') return mockGroqProvider;
      if (providerName.toLowerCase() === 'openrouter') return mockOpenRouterProvider;
      return mockGeminiProvider; // default gemini
    })
  };
});

describe('AI Provider Fallback', () => {
  beforeEach(() => {
    mockDb = {};
    vi.clearAllMocks();
    mockGeminiProvider.generate.mockReset();
    mockGroqProvider.generate.mockReset();
    mockOpenRouterProvider.generate.mockReset();
    delete process.env.AI_PROVIDER;
    delete process.env.GROQ_MODEL;
    // Speed up backoff for tests
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function fastForward() {
    for (let i = 0; i < 20; i++) {
      vi.runAllTimers();
      await Promise.resolve();
    }
  }

  it('1. Gemini success -> no fallback', async () => {
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini success', metadata: {} });
    
    const promise = generateText('hello', { phase: '0' });
    await fastForward();
    const result = await promise;
    
    expect(result).toBe('gemini success');
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(1);
    expect(mockGroqProvider.generate).not.toHaveBeenCalled();
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(1);
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ provider: 'gemini', status: 'success' })}));
  });

  it('2. Gemini 429 -> Groq fallback', async () => {
    const error429 = new Error('rate limit');
    error429.status = 429;
    
    // Gemini fails all 3 retries
    mockGeminiProvider.generate.mockRejectedValue(error429);
    // Groq succeeds
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq success', metadata: {} });

    const promise = generateText('hello', { phase: '0' });
    await fastForward();
    const result = await promise;

    expect(result).toBe('groq success');
    // Gemini retried 3 times
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(3);
    // Groq called once
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(1);
    
    // Usage logs: 3 failures for gemini, 1 success for groq
    expect(prisma.aIUsage.create).toHaveBeenCalledTimes(4);
  });

  it('3. Gemini quota_exceeded -> Groq fallback', async () => {
    const quotaError = new Error('quota exceeded');
    quotaError.status = 403;
    mockGeminiProvider.generate.mockRejectedValue(quotaError);
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq success', metadata: {} });

    const promise = generateText('hello', { phase: '0' });
    await fastForward();
    const result = await promise;

    expect(result).toBe('groq success');
  });

  it('4. Gemini 503 -> Groq fallback', async () => {
    const error503 = new Error('temporary service unavailable');
    error503.status = 503;
    mockGeminiProvider.generate.mockRejectedValue(error503);
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq success', metadata: {} });

    const promise = generateText('hello', { phase: '0' });
    await fastForward();
    const result = await promise;

    expect(result).toBe('groq success');
  });

  it('5. Gemini 401 -> NO fallback', async () => {
    const error401 = new Error('unauthorized');
    error401.status = 401;
    mockGeminiProvider.generate.mockRejectedValue(error401);

    let error;
    generateText('hello', { phase: '0' }).catch(e => error = e);
    await fastForward();

    expect(error).toBeDefined();
    expect(error.message).toBe('unauthorized');
    expect(mockGroqProvider.generate).not.toHaveBeenCalled();
  });

  it('6. Gemini 400 -> NO fallback', async () => {
    const error400 = new Error('bad request');
    error400.status = 400;
    mockGeminiProvider.generate.mockRejectedValue(error400);

    let error;
    generateText('hello', { phase: '0' }).catch(e => error = e);
    await fastForward();

    expect(error).toBeDefined();
    expect(error.message).toBe('bad request');
    expect(mockGroqProvider.generate).not.toHaveBeenCalled();
  });

  it('7. Groq success -> no fallback', async () => {
    // phase 1.2 routes to groq
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq ok', metadata: {} });
    const promise = generateText('hello', { phase: '1.2' });
    await fastForward();
    const result = await promise;
    expect(result).toBe('groq ok');
    expect(mockGeminiProvider.generate).not.toHaveBeenCalled();
  });

  it('8. Groq 429 -> Gemini fallback', async () => {
    const error429 = new Error('rate limit');
    error429.status = 429;
    mockGroqProvider.generate.mockRejectedValue(error429);
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini fallback ok', metadata: {} });

    const promise = generateText('hello', { phase: '1.2' }); // starts with groq
    await fastForward();
    const result = await promise;

    expect(result).toBe('gemini fallback ok');
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(3);
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(1);
  });

  it('8.5 Groq HTTP 413 token-limit -> immediate Gemini fallback (no 3x retries)', async () => {
    const error413 = new Error('Request too large for model ... on tokens per minute (TPM)');
    error413.status = 413;
    error413.code = 'rate_limit_exceeded';
    
    mockGroqProvider.generate.mockRejectedValue(error413);
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini success from 413', metadata: {} });

    const promise = generateText('hello', { phase: '1.2' }); // starts with groq
    await fastForward();
    const result = await promise;

    expect(result).toBe('gemini success from 413');
    // Groq should be called EXACTLY once because of immediate fallback!
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(1);
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(1);
    
    // Check AIUsage tracking
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ provider: 'groq', status: 'rate_limit' })}));
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ provider: 'gemini', status: 'success' })}));
  });

  it('9 & 10. Both providers fail -> normalized error, no infinite loop', async () => {
    const error429 = new Error('rate limit');
    error429.status = 429;
    mockGeminiProvider.generate.mockRejectedValue(error429);
    mockGroqProvider.generate.mockRejectedValue(error429);
    mockOpenRouterProvider.generate.mockRejectedValue(error429);

    let error;
    const promise = generateText('hello', { phase: '0' });
    await fastForward();

    try {
      await promise;
    } catch (e) {
      error = e;
    }

    expect(error).toBeDefined();
    expect(error.message).toBe('rate limit');
    
    // Each retries 3 times, then stops. No infinite loop.
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(3);
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(3);
    expect(mockOpenRouterProvider.generate).toHaveBeenCalledTimes(3);
  });

  it('12 & 13. Successful fallback result is cached correctly', async () => {
    const error429 = new Error('rate limit');
    error429.status = 429;
    
    mockGeminiProvider.generate.mockRejectedValue(error429);
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq fallback success', metadata: {} });

    const generateFn = () => {
      const p = generateText('hello', { phase: '0' });
      return p;
    };

    const cacheKey = 'fallback_cache_test';
    const resultPromise = checkCacheOrGenerate(
      { cacheKey, phase: '0', ttlDays: null },
      generateFn
    );

    // fast forward all delays
    await fastForward();

    const result = await resultPromise;
    expect(result).toBe('groq fallback success');

    // Cache should contain groq as the provider, NOT gemini, even though phase 0 default is gemini.
    const cachedRecord = mockDb[cacheKey];
    expect(cachedRecord.provider).toBe('groq');
    expect(cachedRecord.result).toBe('groq fallback success');
  });
});
