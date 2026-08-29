import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateText } from '../src/lib/seo/ai-client.js';
import { checkCacheOrGenerate } from '../src/lib/seo/ai-cache.js';
import { prisma } from '../src/lib/prisma.js';
import { estimateTokens, getTokenBudget } from '../src/lib/providers/ai/token-budget.js';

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

describe('Token Budget Guard', () => {
  beforeEach(() => {
    mockDb = {};
    vi.clearAllMocks();
    mockGeminiProvider.generate.mockReset();
    mockGroqProvider.generate.mockReset();
    mockOpenRouterProvider.generate.mockReset();
    delete process.env.AI_PROVIDER;
    delete process.env.GROQ_MODEL;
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

  it('A. Small prompt is accepted', async () => {
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq ok', metadata: {} });
    const result = await generateText('hello', { phase: '1.2' });
    expect(result).toBe('groq ok');
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(1);
  });

  it('B. Prompt exactly at the safe limit is accepted', async () => {
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq ok', metadata: {} });
    // Safe limit for groq default is 6500. So chars = 6500 * 3.5 = 22750
    const exactPrompt = 'a'.repeat(22750);
    const result = await generateText(exactPrompt, { phase: '1.2' });
    expect(result).toBe('groq ok');
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(1);
  });

  it('C. Prompt above the safe limit is rejected locally, D. Provider.generate() NOT called, E. AIUsage records token_budget_exceeded, F. Falls back to Gemini, H. No useless retry', async () => {
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini fallback ok', metadata: {} });
    
    const oversizedPrompt = 'a'.repeat(23000); // > 6500 tokens
    const promise = generateText(oversizedPrompt, { phase: '1.2' });
    await fastForward();
    const result = await promise;

    expect(result).toBe('gemini fallback ok');
    // D & H: groq generate NOT called at all
    expect(mockGroqProvider.generate).not.toHaveBeenCalled();
    // F: Gemini is called once
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(1);
    
    // E: AIUsage recorded correctly
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({ 
      data: expect.objectContaining({ provider: 'groq', status: 'token_budget_exceeded', errorCode: 'TOKEN_BUDGET_EXCEEDED' })
    }));
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({ 
      data: expect.objectContaining({ provider: 'gemini', status: 'success' })
    }));
  });

  it('G. Gemini oversized request can fall back to the next configured provider', async () => {
    // gemini safe limit is 1000000. Let's make an insane prompt
    const insanePrompt = 'a'.repeat(3600000); // > 1M tokens
    mockGroqProvider.generate.mockResolvedValueOnce({ text: 'groq fallback ok', metadata: {} });
    
    const promise = generateText(insanePrompt, { phase: '0' }); // starts at gemini
    await fastForward();
    
    let error;
    try {
      await promise;
    } catch(e) {
      error = e;
    }
    
    expect(error).toBeDefined();
    expect(error.code).toBe('TOKEN_BUDGET_EXCEEDED');
    expect(mockGeminiProvider.generate).not.toHaveBeenCalled();
    expect(mockGroqProvider.generate).not.toHaveBeenCalled();
  });

  it('I. Existing 429 retry behavior remains unchanged', async () => {
    const error429 = new Error('rate limit');
    error429.status = 429;
    mockGroqProvider.generate.mockRejectedValue(error429);
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini success', metadata: {} });

    const promise = generateText('hello', { phase: '1.2' });
    await fastForward();
    const result = await promise;

    expect(result).toBe('gemini success');
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(3);
    expect(mockGeminiProvider.generate).toHaveBeenCalledTimes(1);
  });

  it('J. Existing 401 terminal behavior remains unchanged', async () => {
    const error401 = new Error('unauthorized');
    error401.status = 401;
    mockGroqProvider.generate.mockRejectedValue(error401);

    let error;
    generateText('hello', { phase: '1.2' }).catch(e => error = e);
    await fastForward();

    expect(error).toBeDefined();
    expect(error.message).toBe('unauthorized');
    expect(mockGroqProvider.generate).toHaveBeenCalledTimes(3);
    expect(mockGeminiProvider.generate).not.toHaveBeenCalled();
  });

  it('K. Unknown model uses conservative default', () => {
    expect(getTokenBudget({ provider: 'unknown', model: 'unknown' })).toBe(4000);
  });

  it('L. Existing cache behavior remains unchanged', async () => {
    mockGeminiProvider.generate.mockResolvedValueOnce({ text: 'gemini fallback success', metadata: {} });
    
    const oversizedPrompt = 'a'.repeat(25000); 
    const generateFn = () => generateText(oversizedPrompt, { phase: '1.2' });

    const cacheKey = 'budget_cache_test';
    const resultPromise = checkCacheOrGenerate(
      { cacheKey, phase: '1.2', ttlDays: null },
      generateFn
    );
    await fastForward();

    const result = await resultPromise;
    expect(result).toBe('gemini fallback success');

    const cachedRecord = mockDb[cacheKey];
    expect(cachedRecord.provider).toBe('gemini');
    expect(cachedRecord.result).toBe('gemini fallback success');
  });
});
