import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import { processPhase1_3Job } from '@/lib/seo/phase1-3';
import { generateText } from '@/lib/seo/ai-client';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    phase1_3Job: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    keyword: {
      findUnique: vi.fn(),
    },
    contentBlueprint: {
      upsert: vi.fn(),
    },
    crawlJob: {
      findFirst: vi.fn()
    },
    crawledPage: {
      findMany: vi.fn()
    }
  }
}));

vi.mock('@/lib/seo/ai-client', () => ({
  generateText: vi.fn()
}));

vi.mock('@/lib/seo/ai-cache', () => ({
  checkCacheOrGenerate: vi.fn(),
  buildCacheKey: (parts) => parts.join('-'),
  AI_CACHE_TTL: { phase1_3: 30 }
}));

import { checkCacheOrGenerate } from '@/lib/seo/ai-cache';

describe('Phase 1.3 - Blueprint Generation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes internal_link_strategy and trust_strategy to the prompt and persists the AI output correctly', async () => {
    const mockKeywordId = 'keyword-123';
    const mockProjectId = 'proj-456';

    const mockJob = { id: 'job-789', keyword_id: mockKeywordId };
    
    const mockKeywordData = {
      id: mockKeywordId,
      keyword: 'test keyword',
      target_region: 'us',
      recommendation: { selected_topic: 'test', selected_content_type: 'guide', primary_topic: { search_intent: 'info' } },
      page_setup: { approved_url: '/test', approved_meta_title: 'Test', approved_meta_description: 'Test' },
      metrics: [{}],
      serp_snapshots: [{}],
      competitor_analyses: [{
        updated_at: new Date('2023-01-01'),
        final_strategy: {},
        topic_matrix: {},
        content_gaps: {},
        keyword_gaps: {},
        entity_gaps: {},
        our_website_advantages: {},
        internal_link_strategy: [
          {
            reason: "Build authority",
            source_page: "/services/ai-development-services/",
            target_topic: "Custom AI Development Services"
          }
        ],
        trust_strategy: [
          "Display enterprise case studies",
          "Display compliance certifications"
        ],
        competitor_pages: []
      }],
      project: {
        website_profile: {
          updated_at: new Date('2023-01-01'),
          business_description: 'Test Business',
          services: [],
          topics: [],
          locations: [],
          important_pages: []
        },
        normalized_domain: "example.com"
      }
    };

    prisma.crawlJob.findFirst.mockResolvedValue({ id: 'crawl-123' });
    prisma.crawledPage.findMany.mockResolvedValue([
      { url: '/services/ai-development-services/', title: 'AI Services' },
      { url: '/test', title: 'Test Page' },
      { url: '/about', title: 'About' }
    ]);

    prisma.phase1_3Job.findUnique.mockResolvedValue(mockJob);
    prisma.keyword.findUnique.mockResolvedValue(mockKeywordData);

    // Mock AI response
    const mockAiResponse = JSON.stringify({
      search_intent: {},
      primary_keyword: "test",
      secondary_keywords: [],
      entities: [],
      h1: {},
      sections: [],
      faqs: [],
      internal_links: [
        {
          source_page: "/services/ai-development-services/",
          target_page: "/test",
          suggested_anchor_topic: "Custom AI Development Services",
          reason: "Build authority",
          priority: "HIGH"
        },
        {
          source_page: "/services/ai-development-services/",
          target_page: "/test/",
          suggested_anchor_topic: "Duplicate",
          reason: "Duplicate",
          priority: "HIGH"
        }
      ],
      external_references: [],
      trust_elements: [
        "Element: Case Studies | Category: Proof | Placement: Sidebar | Reason: Display enterprise case studies",
        "Element: ISO Cert | Category: Compliance | Placement: Footer | Reason: Display compliance certifications"
      ],
      content_depth: {},
      cannibalization: {},
      differentiation_strategy: []
    });

    // Mock cache behavior to immediately execute the generator function
    checkCacheOrGenerate.mockImplementation(async (opts, generator) => {
      return generator();
    });

    generateText.mockResolvedValue(mockAiResponse);

    // Spy on console.log
    const consoleSpy = vi.spyOn(console, 'log');

    await processPhase1_3Job(mockProjectId, mockKeywordId);

    // 1. Verify prompt contains the strategies
    expect(generateText).toHaveBeenCalledTimes(1);
    const promptArg = generateText.mock.calls[0][0];
    
    expect(promptArg).toContain('Internal Link Strategy:');
    expect(promptArg).toContain('/services/ai-development-services/');
    expect(promptArg).toContain('Trust Strategy:');
    expect(promptArg).toContain('Display enterprise case studies');
    
    // 2. Verify debug logging occurred
    expect(consoleSpy).toHaveBeenCalledWith("Phase 1.3 prompt context check:", {
      hasInternalLinks: true,
      hasTrust: true
    });

    // 3. Verify AI output containing internal_links and trust_elements is persisted correctly
    expect(prisma.contentBlueprint.upsert).toHaveBeenCalledTimes(1);
    const upsertArgs = prisma.contentBlueprint.upsert.mock.calls[0][0];
    
    expect(upsertArgs.update.internal_links).toEqual([
      {
        source_page: "/services/ai-development-services/",
        target_page: "/test",
        suggested_anchor_topic: "Custom AI Development Services",
        reason: "Build authority",
        priority: "HIGH"
      }
    ]);
    expect(upsertArgs.update.trust_elements).toEqual([
      "Element: Case Studies | Category: Proof | Placement: Sidebar | Reason: Display enterprise case studies",
      "Element: ISO Cert | Category: Compliance | Placement: Footer | Reason: Display compliance certifications"
    ]);

    // 4. Verify cache key structure for generate_blueprint_v3
    expect(checkCacheOrGenerate).toHaveBeenCalledTimes(1);
    const cacheOpts = checkCacheOrGenerate.mock.calls[0][0];
    expect(cacheOpts.cacheKey).toContain('generate_blueprint_v3');
    expect(cacheOpts.cacheKey).toContain(mockKeywordId);
  });
  describe('Validation Logic (Strict URL Rules)', () => {
    let validateFn;
    let mockKeywordData;
    let mockJob;
    let mockParsedResponse;
    
    beforeEach(async () => {
      mockJob = { id: 'job-789', keyword_id: 'keyword-123' };
      mockKeywordData = {
        id: 'keyword-123',
        keyword: 'test',
        recommendation: { selected_topic: 'test', selected_content_type: 'guide' },
        page_setup: { approved_url: '/source-page' },
        metrics: [{}],
        serp_snapshots: [{}],
        project: { website_profile: {}, normalized_domain: "example.com" },
        competitor_analyses: [{
          internal_link_strategy: [{ source_page: '/source-page' }],
          trust_strategy: ["Trust signal"],
          competitor_pages: []
        }]
      };

      prisma.phase1_3Job.findUnique.mockResolvedValue(mockJob);
      prisma.keyword.findUnique.mockResolvedValue(mockKeywordData);
      prisma.crawlJob.findFirst.mockResolvedValue({ id: 'crawl-123' });
      prisma.crawledPage.findMany.mockResolvedValue([
        { url: '/services/ai-development/', title: 'AI Dev' },
        { url: '/about', title: 'About' },
        { url: '/source-page', title: 'Source' }
      ]);

      checkCacheOrGenerate.mockImplementation(async (opts, generator) => generator());
      generateText.mockResolvedValue('{}');
      
      await processPhase1_3Job('proj-456', 'keyword-123');
      validateFn = generateText.mock.calls[0][1].validateFn;
      vi.clearAllMocks();
    });

    const createValidJSON = (overrides = {}) => {
      const base = {
        search_intent: {}, primary_keyword: "k", secondary_keywords: [],
        entities: [], h1: {}, sections: [], faqs: [1,2,3,4,5],
        internal_links: [], trust_elements: ["t"], external_references: [],
        content_depth: {}, cannibalization: {}, differentiation_strategy: []
      };
      const merged = { ...base, ...overrides };
      return JSON.stringify(merged);
    };

    it('Test 1 - Valid existing target should pass', () => {
      const json = createValidJSON({ internal_links: [{ target_page: '/services/ai-development/' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).not.toThrow();
    });

    it('Test 2 - Hallucinated target should reject and trigger retry', () => {
      const json = createValidJSON({ internal_links: [{ target_page: '/services/generative-ai-development/' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).toThrow(/Hallucinated or external URL detected/);
    });

    it('Test 3 - Self-link should reject', () => {
      const json = createValidJSON({ internal_links: [{ target_page: '/source-page' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).toThrow(/Cannot link page to itself/);
    });

    it('Test 4 - Trailing slash variation should normalize correctly and pass', () => {
      const json = createValidJSON({ internal_links: [{ target_page: '/about/' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).not.toThrow();
      expect(parsed.internal_links[0].target_page).toBe('/about/');
    });

    it('Test 5 - Absolute same-domain URL should normalize correctly and pass', () => {
      const json = createValidJSON({ internal_links: [{ target_page: 'https://example.com/about' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).not.toThrow();
    });

    it('Test 6 - External URL should reject', () => {
      const json = createValidJSON({ internal_links: [{ target_page: 'https://another-domain.com/page' }] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).toThrow(/Hallucinated or external URL detected/);
    });

    it('Test 7 - Duplicate target should deduplicate (validateFn allows it to pass)', () => {
      const json = createValidJSON({ internal_links: [
        { target_page: '/about' },
        { target_page: '/about/' },
        { target_page: 'https://example.com/about' }
      ]});
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).not.toThrow();
    });

    it('Test 8 - No relevant existing target should produce []', () => {
      const json = createValidJSON({ internal_links: [] });
      const parsed = JSON.parse(json);
      expect(() => validateFn(parsed)).not.toThrow();
      expect(parsed.internal_links).toEqual([]);
    });

    it('Test 9 - Missing required field should reject', () => {
      const truncated = JSON.stringify({
        search_intent: {}, primary_keyword: "k", secondary_keywords: [],
        entities: [], h1: {}, sections: [], faqs: [1,2,3,4,5]
      });
      expect(() => validateFn(JSON.parse(truncated))).toThrow(/Missing required field/);
    });
  });
});
