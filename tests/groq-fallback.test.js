import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GroqProvider } from '../src/lib/providers/ai/groq.js';
import { generateText } from '../src/lib/seo/ai-client.js';

// Mock fetch globally
global.fetch = vi.fn();

describe('Groq Provider Error Enrichment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GROQ_API_KEY = 'test_key';
  });

  it('A. Groq 429 error enrichment', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      text: async () => JSON.stringify({
        error: {
          message: 'Rate limit exceeded.',
          code: 'rate_limit_exceeded'
        }
      })
    });

    try {
      await GroqProvider.generate('test');
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error.status).toBe(429);
      expect(error.code).toBe('rate_limit_exceeded');
      expect(error.message).toContain('Groq API Error: 429 Too Many Requests');
    }
  });

  it('B. Groq non-429 error without json code', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      text: async () => 'Plain text error string'
    });

    try {
      await GroqProvider.generate('test');
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error.status).toBe(500);
      expect(error.code).toBeUndefined();
      expect(error.message).toContain('Groq API Error: 500 Internal Server Error - Plain text error string');
    }
  });
});

describe('Fallback classification and routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GROQ_API_KEY = 'test_key';
    process.env.GEMINI_API_KEY = 'test_key';
    process.env.OPENROUTER_API_KEY = 'test_key';
  });

  it('D. Fallback classification - Groq 429 falls back to Gemini', async () => {
    let callCount = 0;
    global.fetch.mockImplementation(async (url) => {
      callCount++;
      if (url.includes('groq')) {
        return {
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          text: async () => JSON.stringify({ error: { code: 'rate_limit_exceeded' } })
        };
      } else if (url.includes('gemini')) {
        return {
          ok: true,
          headers: new Headers(),
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Gemini success' }] } }],
            usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 }
          })
        };
      }
      return { ok: false };
    });

    // Mock prisma to avoid DB calls in test
    vi.mock('@/lib/prisma', () => ({
      prisma: {
        aIUsage: { create: vi.fn() }
      }
    }));

    // Generate text should try Groq, fail with 429, then fallback to Gemini (since Phase 1.4 routes to Groq, and groq falls back to gemini)
    const result = await generateText('test', { phase: '1.4' });
    expect(result).toBe('Gemini success');
    // Groq retries 3 times (total 3 groq calls) then falls back to Gemini (1 call) = 4 calls
    expect(callCount).toBe(4);
  });
});
