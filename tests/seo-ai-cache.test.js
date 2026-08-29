import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkCacheOrGenerate, buildCacheKey, setCachedResult } from '../src/lib/seo/ai-cache';

let mockDb = {};

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    aICache: {
      deleteMany: vi.fn().mockImplementation(async () => {
        mockDb = {};
      }),
      findUnique: vi.fn().mockImplementation(async ({ where }) => {
        return mockDb[where.cacheKey] || null;
      }),
      create: vi.fn().mockImplementation(async ({ data }) => {
        mockDb[data.cacheKey] = data;
        return data;
      }),
      upsert: vi.fn().mockImplementation(async ({ where, update, create }) => {
        const key = where.cacheKey;
        if (mockDb[key]) {
          mockDb[key] = { ...mockDb[key], ...update };
        } else {
          mockDb[key] = { ...create };
        }
        return mockDb[key];
      })
    }
  }
}));

import { prisma } from '../src/lib/prisma';

// Mock generateText which is used as a fallback if cache misses
const mockGenerateText = vi.fn();

describe('AI Response Caching Architecture', () => {
  beforeEach(async () => {
    await prisma.aICache.deleteMany();
    mockGenerateText.mockReset();
  });

  afterEach(async () => {
    await prisma.aICache.deleteMany();
  });

  it('1. Cache miss calls AI', async () => {
    const cacheKey = buildCacheKey(['test1', '123']);
    mockGenerateText.mockResolvedValue('{"result": "new"}');

    const result = await checkCacheOrGenerate(
      { cacheKey, operation: 'test1', ttlDays: null },
      mockGenerateText
    );

    expect(mockGenerateText).toHaveBeenCalledTimes(1);
    expect(result).toBe('{"result": "new"}');
  });

  it('2. Successful AI result is cached', async () => {
    const cacheKey = buildCacheKey(['test2', '123']);
    mockGenerateText.mockResolvedValue('{"result": "new"}');

    await checkCacheOrGenerate(
      { cacheKey, operation: 'test2', ttlDays: null },
      mockGenerateText
    );

    const cached = await prisma.aICache.findUnique({ where: { cacheKey } });
    expect(cached).not.toBeNull();
    expect(cached.result).toBe('{"result": "new"}');
  });

  it('3. Cache hit does not call AI', async () => {
    const cacheKey = buildCacheKey(['test3', '123']);
    mockGenerateText.mockResolvedValue('{"result": "new"}');

    // First call caches it
    await checkCacheOrGenerate(
      { cacheKey, operation: 'test3', ttlDays: null },
      mockGenerateText
    );
    expect(mockGenerateText).toHaveBeenCalledTimes(1);

    // Second call hits cache
    const result2 = await checkCacheOrGenerate(
      { cacheKey, operation: 'test3', ttlDays: null },
      mockGenerateText
    );
    
    expect(mockGenerateText).toHaveBeenCalledTimes(1); // Still 1
    expect(result2).toBe('{"result": "new"}');
  });

  it('4. Expired cache calls AI', async () => {
    const cacheKey = buildCacheKey(['test4', '123']);
    mockGenerateText.mockResolvedValue('{"result": "expired_new"}');

    // Manually set an expired cache
    await prisma.aICache.create({
      data: {
        cacheKey,
        provider: 'test',
        model: 'test',
        operation: 'test4',
        result: '{"result": "old"}',
        expiresAt: new Date(Date.now() - 10000) // Past
      }
    });

    const result = await checkCacheOrGenerate(
      { cacheKey, operation: 'test4', ttlDays: null },
      mockGenerateText
    );

    expect(mockGenerateText).toHaveBeenCalledTimes(1);
    expect(result).toBe('{"result": "expired_new"}');
  });

  it('5. Dependency change causes cache miss', async () => {
    const cacheKeyV1 = buildCacheKey(['test5', 'dep_v1']);
    const cacheKeyV2 = buildCacheKey(['test5', 'dep_v2']);

    mockGenerateText.mockResolvedValueOnce('v1_result').mockResolvedValueOnce('v2_result');

    await checkCacheOrGenerate(
      { cacheKey: cacheKeyV1, operation: 'test5', ttlDays: null },
      mockGenerateText
    );

    const result2 = await checkCacheOrGenerate(
      { cacheKey: cacheKeyV2, operation: 'test5', ttlDays: null },
      mockGenerateText
    );

    expect(mockGenerateText).toHaveBeenCalledTimes(2);
    expect(result2).toBe('v2_result');
  });

  it('9 & 10. Manual regeneration bypasses cache and does not save to cache', async () => {
    const cacheKey = buildCacheKey(['test_manual', '123']);
    mockGenerateText.mockResolvedValue('{"result": "manual"}');

    // Seed existing cache
    await setCachedResult({
      cacheKey,
      provider: 'test',
      model: 'test',
      operation: 'test_manual',
      result: '{"result": "old"}',
      ttlDays: null
    });

    const result = await checkCacheOrGenerate(
      { cacheKey, operation: 'test_manual', forceBypass: true, ttlDays: null },
      mockGenerateText
    );

    expect(mockGenerateText).toHaveBeenCalledTimes(1);
    expect(result).toBe('{"result": "manual"}');

    // Should not have overwritten cache
    const cache = await prisma.aICache.findUnique({ where: { cacheKey } });
    expect(cache.result).toBe('{"result": "old"}');
  });

  it('11. Cache database failure does not break AI generation', async () => {
    const cacheKey = buildCacheKey(['test_fail', '123']);
    mockGenerateText.mockResolvedValue('fallback_success');
    
    // Simulate DB read failure
    vi.spyOn(prisma.aICache, 'findUnique').mockRejectedValueOnce(new Error('DB Down'));

    const result = await checkCacheOrGenerate(
      { cacheKey, operation: 'test_fail', ttlDays: null },
      mockGenerateText
    );

    expect(mockGenerateText).toHaveBeenCalledTimes(1);
    expect(result).toBe('fallback_success');
  });

  it('12. Cache key is deterministic', () => {
    const key1 = buildCacheKey(['analyze', '123', '456']);
    const key2 = buildCacheKey(['analyze', '123', '456']);
    expect(key1).toBe(key2);
  });
});
