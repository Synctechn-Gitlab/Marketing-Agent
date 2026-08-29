import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processPhase1_2Job } from '../src/lib/seo/phase1-2';
import { prisma } from '../src/lib/prisma';
import * as aiClient from '../src/lib/seo/ai-client';
import * as compCrawler from '../src/lib/seo/serp-data/competitor-crawler';

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    phase1_2Job: { update: vi.fn() },
    keyword: { findUnique: vi.fn() },
    project: { findUnique: vi.fn() },
    pageSetupRecommendation: { findUnique: vi.fn() },
    contentRecommendation: { findUnique: vi.fn() },
    websiteProfile: { findUnique: vi.fn() },
    serpSnapshot: { create: vi.fn() },
    competitorAnalysis: { upsert: vi.fn(), update: vi.fn() },
    competitorPageData: { deleteMany: vi.fn(), create: vi.fn() }
  }
}));

vi.mock('../src/lib/seo/serp-data/real-serp', () => {
  return {
    DuckDuckGoSerpProvider: class {
      constructor() {
        this.name = 'DuckDuckGo';
      }
      async getSerpData() {
        return {
          ranking_pages: [
            { url: 'https://comp1.com/page', title: 'Comp 1', description: 'Desc 1' }
          ]
        };
      }
    }
  };
});

vi.mock('../src/lib/seo/serp-data/competitor-crawler', () => ({
  crawlCompetitorPage: vi.fn()
}));

vi.mock('../src/lib/seo/ai-client', () => ({
  generateText: vi.fn(),
  validateAIProvider: vi.fn()
}));

describe('Phase 1.2 Context Optimization', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('passes headings and capped text_content to AI prompt', async () => {
    prisma.keyword.findUnique.mockResolvedValue({ id: 'k1', keyword: 'test', target_region: 'US', target_language: 'en' });
    prisma.project.findUnique.mockResolvedValue({ id: 'p1', normalized_domain: 'example.com' });
    prisma.pageSetupRecommendation.findUnique.mockResolvedValue({ recommended_url: '/test', recommended_meta_title: 'Test', recommended_meta_description: 'Desc' });
    prisma.contentRecommendation.findUnique.mockResolvedValue({ selected_topic: 'Topic', selected_content_type: 'blog' });
    prisma.websiteProfile.findUnique.mockResolvedValue({ id: 'wp1', services: [], topics: [] });
    prisma.serpSnapshot.create.mockResolvedValue({ id: 's1' });
    prisma.competitorAnalysis.upsert.mockResolvedValue({ id: 'ca1' });

    // Mock crawler to return very long text and headings
    const longText = 'A'.repeat(5000);
    compCrawler.crawlCompetitorPage.mockResolvedValue({
      rank: 1,
      url: 'https://comp1.com/page',
      title: 'Comp 1',
      h1_count: 1,
      h2_count: 2,
      h1: ['Main Heading'],
      h2s: ['Sub 1', 'Sub 2'],
      h3s: ['Deep 1'],
      internal_links_count: 5,
      external_links_count: 2,
      has_schema: true,
      image_count: 1,
      visible_text_content: longText
    });

    // Mock AI return
    aiClient.generateText.mockResolvedValue(JSON.stringify({
      top_10_patterns: {},
      comparison_table: { rows: [] },
      topic_matrix: [],
      keyword_gaps: [],
      entity_gaps: [],
      content_gaps: [],
      our_website_advantages: [],
      internal_link_strategy: [],
      trust_strategy: [],
      final_strategy: {},
      competitors: []
    }));

    await processPhase1_2Job('job1', 'p1', 'k1');

    // Check what was passed to generateText
    expect(aiClient.generateText).toHaveBeenCalled();
    const promptCall = aiClient.generateText.mock.calls[0][0];
    
    // Parse the prompt to verify context
    // The prompt injects JSON using JSON.stringify(competitorPages, null, 2)
    // We can extract it by searching for "TOP 3 COMPETITOR PAGES"
    const match = promptCall.match(/TOP 3 COMPETITOR PAGES \(CRAWLED\):\n([\s\S]+?)\nAnalyze the Top 10/);
    expect(match).toBeTruthy();
    
    const competitorsContext = JSON.parse(match[1]);
    expect(competitorsContext.length).toBe(1);
    
    const comp = competitorsContext[0];
    
    // 1. Verify headings are passed
    expect(comp.h1).toEqual(['Main Heading']);
    expect(comp.h2s).toEqual(['Sub 1', 'Sub 2']);
    expect(comp.h3s).toEqual(['Deep 1']);
    
    // 2. Verify text_content is capped at 2000 chars
    expect(comp.text_content.length).toBe(2000);
    expect(comp.text_content).toBe('A'.repeat(2000));
    
    // 3. Verify existing metadata remains
    expect(comp.h1_count).toBe(1);
    expect(comp.h2_count).toBe(2);
    expect(comp.internal_links).toBe(5);
    expect(comp.has_schema).toBe(true);
  });
});
