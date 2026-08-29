import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateText, validateAIProvider } from '../src/lib/seo/ai-client.js';
import { OpenRouterProvider } from '../src/lib/providers/ai/openrouter.js';
import { checkCacheOrGenerate } from '../src/lib/seo/ai-cache.js';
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

const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('OpenRouter Integration', () => {
  beforeEach(() => {
    mockDb = {};
    vi.clearAllMocks();
    mockFetch.mockReset();
    process.env.OPENROUTER_API_KEY = 'test_key';
    process.env.OPENROUTER_MODEL = 'openrouter/free';
    delete process.env.AI_PROVIDER;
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

  it('A. Provider validates with API key', () => {
    process.env.AI_PROVIDER = 'openrouter';
    expect(() => validateAIProvider()).not.toThrow();
  });

  it('B. Missing API key fails validation', () => {
    process.env.AI_PROVIDER = 'openrouter';
    delete process.env.OPENROUTER_API_KEY;
    expect(() => validateAIProvider()).toThrow('OPENROUTER_API_KEY is not set');
  });

  it('C. Successful generation & D. Token metadata mapping', async () => {
    process.env.AI_PROVIDER = 'openrouter';
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'hello from openrouter' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
      })
    });

    const result = await generateText('hello', { phase: '0', provider: 'openrouter' }); 
    expect(result).toBe('hello from openrouter');
    
    // L. AIUsage provider/model tracking
    expect(prisma.aIUsage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        provider: 'openrouter',
        model: 'openrouter/free',
        status: 'success',
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15
      })
    }));
  });

  it('E. JSON generation & F. System instruction mapping', async () => {
    process.env.AI_PROVIDER = 'openrouter';
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"status":"ok"}' } }],
        usage: {}
      })
    });

    await generateText('generate json', { provider: 'openrouter', systemInstruction: 'be json', responseMimeType: 'application/json' });
    
    const fetchArgs = mockFetch.mock.calls[0];
    const payload = JSON.parse(fetchArgs[1].body);
    
    expect(payload.response_format).toEqual({ type: 'json_object' });
    expect(payload.messages[0]).toEqual({ role: 'system', content: 'be json' });
    expect(payload.messages[1]).toEqual({ role: 'user', content: 'generate json' });
  });

  it('G. 401 handling -> Retries, then fails', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      text: async () => 'Invalid Key'
    });

    let error;
    generateText('hello', { provider: 'openrouter' }).catch(e => error = e);
    await fastForward();

    expect(error).toBeDefined();
    expect(error.status).toBe(401);
    expect(mockFetch).toHaveBeenCalledTimes(3); 
  });

  it('H. 429 handling -> Retry', async () => {
    process.env.AI_PROVIDER = 'openrouter';
    
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      text: async () => 'Rate limit'
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }], usage: {} })
    });

    const promise = generateText('hello', { provider: 'openrouter' });
    await fastForward();
    await promise;

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
