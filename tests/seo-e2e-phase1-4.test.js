import 'dotenv/config';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { processPhase1_4Job } from '@/lib/seo/phase1-4';

const originalFetch = global.fetch;

describe('E2E Phase 1.4 Mocked Fallback Verification', () => {
  let groqCalls = 0;
  let geminiCalls = 0;
  let openRouterCalls = 0;
  const blogKwId = '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded';
  const projectId = '556e09a7-1c47-498b-aaa4-f01a0e3adf0b';

  beforeEach(async () => {
    groqCalls = 0;
    geminiCalls = 0;
    openRouterCalls = 0;
    const kwExists = await prisma.keyword.findUnique({ where: { id: blogKwId } });
    if (!kwExists) {
      console.log('Skipping test: Required seed keyword not found in database.');
      return;
    }
    
    // Clear state
    await prisma.phase1_4Job.updateMany({
      where: { keyword_id: blogKwId },
      data: { status: 'pending', progress: 0, current_section: null }
    });
    await prisma.contentDraft.deleteMany({ where: { keyword_id: blogKwId } });
    await prisma.aICache.deleteMany({ where: { phase: '1.4' } });
    
    // Mock fetch
    global.fetch = vi.fn(async (url, options) => {
      if (url.includes('api.groq.com')) {
        groqCalls++;
        return {
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          text: async () => JSON.stringify({ error: { message: 'Rate limit exceeded.', code: 'rate_limit_exceeded' } })
        };
      }
      
      if (url.includes('gemini') || url.includes('generativelanguage.googleapis.com')) {
        geminiCalls++;
        return {
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          headers: new Headers(),
          text: async () => JSON.stringify({ error: { message: 'Quota exceeded', code: 'rate_limit_exceeded' } })
        };
      }
      
      if (url.includes('openrouter.ai')) {
        openRouterCalls++;
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: '<p>OpenRouter fallback generated content!</p>' } }],
            usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }
          })
        };
      }
      
      return originalFetch(url, options);
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('generates content by triggering fallback chain through groq -> gemini -> openrouter', async () => {
    const kwExists = await prisma.keyword.findUnique({ where: { id: blogKwId } });
    if (!kwExists) {
      console.log('Skipping assertion: Required seed keyword not found.');
      return;
    }
    
    await processPhase1_4Job(projectId, blogKwId);

    const job = await prisma.phase1_4Job.findUnique({ where: { keyword_id: blogKwId } });
    const draft = await prisma.contentDraft.findUnique({ where: { keyword_id: blogKwId } });

    console.log(`\n=================== E2E RESULT ===================`);
    console.log(`Groq Calls: ${groqCalls} (Expected 3 retries per chunk before fallback)`);
    console.log(`Gemini Calls: ${geminiCalls} (Expected 3 retries per chunk before fallback)`);
    console.log(`OpenRouter Calls: ${openRouterCalls} (Expected successful fallback)`);
    
    expect(job?.status).toBe('awaiting_review');
    expect(draft).toBeDefined();
    expect(draft?.sections?.length).toBeGreaterThan(0);
    expect(draft?.sections[0].content).toContain('OpenRouter fallback generated content!');
    
    // Total chunks for this blueprint might be 1 intro + sections + FAQs. 
    // At least 1 chunk means at least 3 groq calls, 3 gemini calls, and 1 openrouter call.
    expect(groqCalls).toBeGreaterThanOrEqual(3);
    expect(geminiCalls).toBeGreaterThanOrEqual(3);
    expect(openRouterCalls).toBeGreaterThanOrEqual(1);
  }, 120000); // 2 min timeout for multiple retries across chunks
});
