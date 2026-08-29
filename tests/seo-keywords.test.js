import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { POST as addKeyword } from '../src/app/api/projects/[id]/keywords/route';
import { POST as analyzeKeyword } from '../src/app/api/projects/[id]/keywords/[keywordId]/analyze/route';
import { POST as approveKeyword } from '../src/app/api/projects/[id]/keywords/[keywordId]/approve/route';

// Mock dependencies
vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findUnique: vi.fn() },
    keyword: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
    websiteProfile: { findUnique: vi.fn() },
    crawlJob: { findFirst: vi.fn() },
    $transaction: vi.fn(async (cb) => {
      return await cb({
        keyword: { update: vi.fn() },
        contentStrategy: { upsert: vi.fn() }
      });
    })
  }
}));

vi.mock('@/lib/seo/keyword-data', () => ({
  fetchKeywordMetrics: vi.fn().mockResolvedValue({
    search_volume: 5000,
    keyword_difficulty: 50,
    competition: 0.5,
    cpc: 2.0,
    search_intent: 'Commercial',
    is_mocked: true
  })
}));

vi.mock('@/lib/seo/intelligence', () => ({
  analyzeKeywordRelevance: vi.fn().mockResolvedValue({
    is_recommended: true,
    search_intent: 'Commercial',
    website_relevance: 'High',
    opportunity_score: 'High',
    recommendation_reason: 'Matches perfectly'
  }),
  generateContentStrategy: vi.fn().mockResolvedValue({
    blog_topics: [{ topic: 'Test Topic' }],
    service_pages: [{ topic: 'Test Service' }],
    cannibalization_warnings: []
  })
}));

describe('Keyword Intelligence Add-on', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adds a new keyword and normalizes it', async () => {
    prisma.project.findUnique.mockResolvedValueOnce({
      id: 'proj1',
      target_region: 'US',
      target_language: 'en'
    });
    prisma.keyword.findUnique.mockResolvedValueOnce(null); // No duplicate
    
    const mockCreated = { id: 'kw1', keyword: '  AI Company  ', normalized_keyword: 'ai company', status: 'SUBMITTED' };
    prisma.keyword.create.mockResolvedValueOnce(mockCreated);

    const req = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ keyword: '  AI Company  ' })
    });

    const res = await addKeyword(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(prisma.keyword.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        keyword: 'AI Company',
        normalized_keyword: 'ai company',
        status: 'SUBMITTED'
      })
    }));
  });

  it('analyzes a keyword and updates state to WAITING_FOR_APPROVAL', async () => {
    prisma.keyword.findUnique.mockResolvedValueOnce({ id: 'kw1', project_id: 'proj1', keyword: 'AI' });
    prisma.websiteProfile.findUnique.mockResolvedValueOnce({ id: 'prof1' });
    prisma.crawlJob.findFirst.mockResolvedValueOnce(null);

    prisma.keyword.update.mockResolvedValueOnce({}); // Status to ANALYZING
    prisma.keyword.update.mockResolvedValueOnce({ id: 'kw1', status: 'WAITING_FOR_APPROVAL' });

    const req = new Request('http://localhost', { method: 'POST' });
    const res = await analyzeKeyword(req, { params: Promise.resolve({ id: 'proj1', keywordId: 'kw1' }) });

    expect(res.status).toBe(200);
    
    // The second update call should contain the analysis results
    expect(prisma.keyword.update).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'WAITING_FOR_APPROVAL',
        search_volume: 5000,
        is_recommended: true
      })
    }));
  });

  it('approves a keyword and generates a strategy', async () => {
    prisma.keyword.findUnique.mockResolvedValueOnce({ id: 'kw1', project_id: 'proj1', status: 'WAITING_FOR_APPROVAL' });
    prisma.websiteProfile.findUnique.mockResolvedValueOnce({ id: 'prof1' });
    prisma.crawlJob.findFirst.mockResolvedValueOnce(null);

    const req = new Request('http://localhost', { method: 'POST' });
    const res = await approveKeyword(req, { params: Promise.resolve({ id: 'proj1', keywordId: 'kw1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe('APPROVED');
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
