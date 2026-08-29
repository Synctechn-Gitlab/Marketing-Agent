import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateWebsiteIntelligence } from '../src/lib/seo/intelligence';
import { prisma } from '../src/lib/prisma';

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      constructor() {
        this.models = {
          generateContent: vi.fn().mockResolvedValue({
            text: JSON.stringify({
              business_description: 'A plumbing company',
              industries: [{ name: 'Home Services', source_urls: ['https://example.com/services'] }],
              services: [{ name: 'Plumbing', description: 'Fixing pipes', source_urls: ['https://example.com/services'] }],
              topics: [],
              locations: [],
              important_pages: [{ url: 'https://example.com/services', page_type: 'product', confidence_score: 0.9 }]
            })
          })
        };
      }
    }
  };
});

vi.mock('@/lib/prisma', () => ({
  prisma: {
    crawlJob: { findFirst: vi.fn() },
    websiteProfile: { deleteMany: vi.fn(), create: vi.fn(), findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    aICache: { findUnique: vi.fn(), upsert: vi.fn() },
    aIUsage: { create: vi.fn() }
  }
}));

describe('Intelligence Engine', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.GEMINI_API_KEY = 'test-key';
  });

  it('generates a profile successfully', async () => {
    // Mock Crawl Job
    prisma.crawlJob.findFirst.mockResolvedValueOnce({
      id: 'job-1',
      project_id: 'proj-1',
      status: 'completed',
      crawled_pages: [
        {
          url: 'https://example.com/services',
          title: 'Our Services',
          h1: ['Plumbing and Heating'],
          h2: ['Residential Plumbing']
        }
      ]
    });

    // Mock Prisma Create
    prisma.websiteProfile.create.mockResolvedValueOnce({ id: 'prof-1' });

    const result = await generateWebsiteIntelligence('proj-1');
    expect(result).toEqual({ id: 'prof-1' });

    // Assert that we sent the right data to Prisma
    expect(prisma.websiteProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          project_id: 'proj-1',
          business_description: 'A plumbing company',
          services: expect.objectContaining({
            create: [
              { name: 'Plumbing', description: 'Fixing pipes', source_urls: ['https://example.com/services'] }
            ]
          })
        })
      })
    );
  });

  it('throws an error if no API key is provided', async () => {
    prisma.crawlJob.findFirst.mockResolvedValueOnce({ id: '123', project_id: 'proj-1', crawled_pages: [{ id: 'p1', url: 'https://test.com', type: 'page', text_content: 'test', status: 'scraped' }] });
    const oldGemini = process.env.GEMINI_API_KEY;
    const oldOpenRouter = process.env.OPENROUTER_API_KEY;
    const oldGroq = process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GROQ_API_KEY;
    
    // It could throw any of the "not set" errors depending on the priority order, so just check for "not set"
    await expect(generateWebsiteIntelligence('proj-1')).rejects.toThrow('not set');
    
    process.env.GEMINI_API_KEY = oldGemini;
    process.env.OPENROUTER_API_KEY = oldOpenRouter;
    process.env.GROQ_API_KEY = oldGroq;
  });

  it('throws an error if no completed crawl job is found', async () => {
    prisma.crawlJob.findFirst.mockResolvedValueOnce(null);
    await expect(generateWebsiteIntelligence('proj-1')).rejects.toThrow('No completed crawl job found');
  });
});

import { calculateContentTypeFit } from '../src/lib/seo/scoring';
import { classifySerpPageTypes } from '../src/lib/seo/intelligence';
import { DuckDuckGoSerpProvider } from '../src/lib/seo/serp-data/real-serp';

describe('SERP Classification & Scoring', () => {
  // Test 1 — Real SERP payload
  it('correctly scores a real SERP payload', () => {
    const serpClassification = {
      status: 'analyzed',
      classifications: [
        { type: 'blog' }, { type: 'blog' }, { type: 'blog' }, { type: 'blog' },
        { type: 'blog' }, { type: 'blog' }, { type: 'blog' }, { type: 'blog' },
        { type: 'service_page' }, { type: 'service_page' }
      ]
    };
    
    const result = calculateContentTypeFit(serpClassification, 'informational', { services: [] }, 'keyword');
    expect(result.blog_score).toBe(8 * 5 + 30); // 40 + 30 = 70
    expect(result.service_page_score).toBe(2 * 5); // 10
    expect(result.recommended_type).toBe('blog');
    expect(result.confidence).toBe('HIGH');
  });

  // Test 2 — SERP schema normalization
  it('DuckDuckGoSerpProvider returns standard schema', async () => {
    // Stub fetch
    global.fetch = vi.fn(() => Promise.resolve({
      text: () => Promise.resolve(`
        <div class="result"><a class="result__a" href="https://example.com/blog">Title</a><a class="result__snippet">Desc</a></div>
      `)
    }));
    
    const provider = new DuckDuckGoSerpProvider();
    const result = await provider.getSerpData({ keyword: 'test' });
    
    expect(result.status).toBe('success');
    expect(result.organic_results.length).toBeGreaterThan(0);
    expect(result.organic_results[0]).toHaveProperty('url');
    expect(result.organic_results[0]).toHaveProperty('title');
    expect(result.organic_results[0]).toHaveProperty('snippet');
  });

  // Test 3 — SERP unavailable
  it('gracefully handles SERP unavailable state', async () => {
    global.fetch = vi.fn(() => Promise.reject(new Error('Network error')));
    const provider = new DuckDuckGoSerpProvider();
    const data = await provider.getSerpData({ keyword: 'test' });
    expect(data.status).toBe('failed');
    
    const classification = await classifySerpPageTypes(data);
    expect(classification.status).toBe('unavailable');
    
    const fit = calculateContentTypeFit(classification, 'unknown', null, 'test');
    expect(fit.confidence).toBe('INSUFFICIENT');
    expect(fit.recommended_type).toBeNull();
    expect(fit.reason).toContain('SERP data is currently unavailable');
    expect(fit.blog_score).toBe(0);
    expect(fit.service_page_score).toBe(0);
  });

  // Test 4 — SERP classification failure
  it('gracefully handles SERP classification failure', async () => {
    // We can just test the scoring part for classification_failed because 
    // classifySerpPageTypes is tested indirectly via intelligence
    const fit = calculateContentTypeFit({ status: 'classification_failed', classifications: [{ type: 'blog' }] }, 'unknown', null, 'test');
    expect(fit.reason).toContain('SERP was analyzed but classification confidence is low');
    expect(fit.confidence).toBe('INSUFFICIENT');
  });

  // Test 5 — Unknown search intent
  it('treats null/empty intent as unknown and does not hallucinate', () => {
    const fit = calculateContentTypeFit({ status: 'analyzed', classifications: [] }, null, null, 'test');
    expect(fit.reason).toContain('Search intent is currently unknown');
    expect(fit.reason).not.toContain('informational');
  });

  // Test 6 — Missing website data
  it('does not give an arbitrary blog +10 bonus for missing website data', () => {
    const fit = calculateContentTypeFit({ status: 'analyzed', classifications: [] }, 'unknown', null, 'test');
    expect(fit.website_alignment).toBe('Insufficient Data');
    expect(fit.blog_score).toBe(0); // Before, it would be 10!
  });

  // Test 7 — Strong informational keyword
  it('correctly scores a strong informational keyword', () => {
    const fit = calculateContentTypeFit(
      { status: 'analyzed', classifications: [{ type: 'blog' }, { type: 'blog' }] },
      'informational', null, 'test'
    );
    expect(fit.blog_score).toBe(40); // 2*5 + 30
    expect(fit.recommended_type).toBe('blog');
    expect(fit.confidence).toBe('MEDIUM');
  });

  // Test 8 — Strong commercial keyword
  it('correctly scores a strong commercial keyword with matching website service', () => {
    const fit = calculateContentTypeFit(
      { status: 'analyzed', classifications: [{ type: 'service_page' }, { type: 'service_page' }] },
      'commercial', 
      { services: [{ name: 'Test Service', description: 'test' }] }, 
      'test'
    );
    expect(fit.service_page_score).toBe(60); // 2*5 + 30 + 20
    expect(fit.recommended_type).toBe('landing_page');
    expect(fit.confidence).toBe('HIGH');
  });

  // Test 9 — Insufficient evidence
  it('reports INSUFFICIENT when score is low', () => {
    const fit = calculateContentTypeFit(
      { status: 'analyzed', classifications: [{ type: 'blog' }] }, // Score 5
      'unknown', null, 'test'
    );
    expect(fit.confidence).toBe('INSUFFICIENT');
    expect(fit.recommended_type).toBeNull();
  });

  // Test 10 — Explanation consistency
  it('generates consistent explanations', () => {
    const fit = calculateContentTypeFit(
      { status: 'analyzed', classifications: [{ type: 'blog' }] },
      'informational', 
      { services: [{ name: 'plumbing' }] }, 
      'test' // low match
    );
    expect(fit.reason).toContain('Search intent is classified as informational');
    expect(fit.reason).toContain('SERP shows 1 blogs and 0 service pages');
    expect(fit.reason).toContain('Website alignment is determined as Low Match');
    expect(fit.reason).not.toContain('Unknown');
  });

  // Test 11 — Score bounds
  it('keeps scores between 0 and 100', () => {
    const fit = calculateContentTypeFit(
      { status: 'analyzed', classifications: Array(25).fill({ type: 'blog' }) }, // 25 * 5 = 125
      'informational', null, 'test'
    );
    expect(fit.blog_score).toBe(100);
  });

  // Test 12 — Recommendation consistency
  it('verifies recommendation follows confidence rules', () => {
    const fit = calculateContentTypeFit({ status: 'unavailable', classifications: [] }, 'unknown', null, 'test');
    expect(fit.confidence).toBe('INSUFFICIENT');
    expect(fit.recommended_type).toBeNull();
  });
});
