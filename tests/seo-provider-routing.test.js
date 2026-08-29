import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getAIProviderName } from '../src/lib/providers/ai/index.js';
import { checkCacheOrGenerate, setCachedResult } from '../src/lib/seo/ai-cache.js';
import { generateText } from '../src/lib/seo/ai-client.js';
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
      }),
      deleteMany: vi.fn().mockImplementation(async () => {
        mockDb = {};
      })
    },
    aIUsage: {
      create: vi.fn()
    }
  }
}));

// Mock the provider index to simulate provider responses without hitting real APIs
vi.mock('../src/lib/providers/ai/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getAIProviderName: vi.fn().mockImplementation((options) => {
      // Very basic mimic for the test scope
      if (options.phase === '0' || options.phase === '1.1') return 'gemini';
      if (options.phase) return 'groq';
      return process.env.AI_PROVIDER || 'gemini';
    }),
    getAIProvider: vi.fn().mockImplementation((providerName) => ({
      generate: vi.fn().mockResolvedValue({ 
        text: 'mock response', 
        metadata: { inputTokens: 10, outputTokens: 10, totalTokens: 20 }
      })
    })),
    getAIProviderForRequest: vi.fn().mockImplementation((options) => ({
      generate: vi.fn().mockResolvedValue({ 
        text: 'mock response', 
        metadata: { inputTokens: 10, outputTokens: 10, totalTokens: 20 }
      })
    }))
  };
});

describe('AI Provider Routing & Caching', () => {
  beforeEach(async () => {
    mockDb = {};
    vi.clearAllMocks();
    delete process.env.AI_PROVIDER;
  });

  it('1-5. Resolves correct provider based on phase', async () => {
    const { getAIProviderName: actualName } = await vi.importActual('../src/lib/providers/ai/index.js');
    expect(actualName({ phase: '0' })).toBe('gemini');
    expect(actualName({ phase: '1.1' })).toBe('gemini');
    expect(actualName({ phase: '1.2' })).toBe('groq');
    expect(actualName({ phase: '1.3' })).toBe('gemini');
    expect(actualName({ phase: '1.4' })).toBe('groq');
  });

  it('6. Unknown phase falls back to AI_PROVIDER', async () => {
    const { getAIProviderName: actualName } = await vi.importActual('../src/lib/providers/ai/index.js');
    process.env.AI_PROVIDER = 'some_provider';
    expect(actualName({ phase: '9.9' })).toBe('some_provider');
    delete process.env.AI_PROVIDER;
    expect(actualName({ phase: '9.9' })).toBe('gemini');
  });

  it('7. Explicit provider override works', async () => {
    const { getAIProviderName: actualName } = await vi.importActual('../src/lib/providers/ai/index.js');
    // Should override phase-based routing
    expect(actualName({ phase: '1.2', provider: 'custom' })).toBe('custom');
  });

  it('8. AIUsage records the selected provider', async () => {
    // Phase 1.3 should use groq
    const groqProvider = {
      generate: vi.fn().mockResolvedValue({ text: 'mock text', metadata: {} })
    };
    
    // Specifically return this provider
    const { getAIProvider } = await import('../src/lib/providers/ai/index.js');
    getAIProvider.mockReturnValue(groqProvider);

    await generateText('prompt', { phase: '1.3' });
    
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        provider: 'groq'
      })
    }));
  });

  it('9 & 10. Cache is provider-isolated', async () => {
    const cacheKey = 'test_cache_key';
    const mockGenerate = vi.fn().mockResolvedValue('new generation');

    // Seed a Gemini cache manually
    await setCachedResult({
      cacheKey,
      provider: 'gemini',
      model: 'gemini-3.6-flash',
      operation: 'test_op',
      phase: '1.2', // Phase 1.2 normally routes to Groq
      result: 'old gemini data',
      ttlDays: null
    });

    // Check with phase 1.2 (which resolves to groq)
    // The existing cache is 'gemini', but we need 'groq'
    const result = await checkCacheOrGenerate(
      { cacheKey, operation: 'test_op', phase: '1.2', ttlDays: null },
      mockGenerate
    );

    // It should MISS the cache and call generate
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(result).toBe('new generation');
    
    // Now it should overwrite with groq
    const updatedCache = mockDb[cacheKey];
    expect(updatedCache.provider).toBe('groq');
  });
});
