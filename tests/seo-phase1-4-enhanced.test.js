import 'dotenv/config';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as aiClient from '../src/lib/seo/ai-client.js';
import * as aiCache from '../src/lib/seo/ai-cache.js';
import { processPhase1_4Job } from '../src/lib/seo/phase1-4.js';
import { prisma } from '../src/lib/prisma.js';

// Fully mock the Prisma client
vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    phase1_4Job: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    keyword: {
      findUnique: vi.fn(),
    },
    contentBlueprint: {
      findUnique: vi.fn(),
    },
    contentDraft: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    }
  }
}));

vi.mock('../src/lib/seo/ai-client.js', () => ({
  generateText: vi.fn(),
  validateAIProvider: vi.fn(),
}));

vi.mock('../src/lib/seo/ai-cache.js', () => ({
  buildCacheKey: vi.fn(() => 'cache-key'),
  checkCacheOrGenerate: vi.fn((opt, genFn) => genFn()),
}));

describe('Phase 1.4 SEO Content Editor Enhancements', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupMockData = (decision = 'CREATE_NEW_PAGE', contentType = 'blog') => {
    prisma.phase1_4Job.findUnique.mockResolvedValue({ id: 'job-123', keyword_id: 'kw-123' });
    
    prisma.keyword.findUnique.mockResolvedValue({
      id: 'kw-123',
      keyword: 'test kw',
      recommendation: { selected_content_type: contentType },
      page_setup: { decision },
      project: {
        website_profile: {
          business_description: 'Test business',
          important_pages: [{ url: '/test' }]
        }
      },
      competitor_analyses: decision === 'OPTIMIZE_EXISTING_PAGE' ? [
        {
          our_page_baseline: { html: '<p>Existing Content</p>' },
          topic_gaps: [{ topic: 'Missing AI Concept' }]
        }
      ] : []
    });

    prisma.contentBlueprint.findUnique.mockResolvedValue({
      id: 'bp-123',
      keyword_id: 'kw-123',
      h1: { heading: 'Test H1' },
      sections: [
        { type: 'h2', heading: 'Sec 1', purpose: 'p1', intent: 'i1' },
        { type: 'h2', heading: 'Sec 2', purpose: 'p2', intent: 'i2' },
        { type: 'h2', heading: 'Sec 3', purpose: 'p3', intent: 'i3' },
        { type: 'h2', heading: 'Sec 4', purpose: 'p4', intent: 'i4' }
      ],
      faqs: [],
      internal_links: [],
      trust_elements: []
    });

    prisma.contentDraft.findUnique.mockResolvedValue(null);
    prisma.contentDraft.create.mockResolvedValue({ id: 'draft-123', sections: [], faqs: [] });
    prisma.contentDraft.update.mockResolvedValue({});
    prisma.phase1_4Job.update.mockResolvedValue({});
  };

  it('generates content in ENHANCE mode and injects existing baseline', async () => {
    setupMockData('OPTIMIZE_EXISTING_PAGE', 'blog');
    aiClient.generateText.mockResolvedValue('<p>Test HTML</p>');
    
    await processPhase1_4Job('proj-123', 'kw-123');
    
    const calls = aiClient.generateText.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    const firstCallPrompt = calls[0][0];
    const firstCallSys = calls[0][1].systemInstruction;
    
    expect(firstCallSys).toContain('MODE: ENHANCE');
    expect(firstCallSys).toContain('Preserve and improve existing content');
    expect(firstCallPrompt).toContain('Missing AI Concept');
    expect(firstCallPrompt).toContain('Existing Content');
  });

  it('generates content in CREATE mode and does not inject baseline', async () => {
    setupMockData('CREATE_NEW_PAGE', 'blog');
    aiClient.generateText.mockResolvedValue('<p>Test HTML</p>');
    
    await processPhase1_4Job('proj-123', 'kw-123');
    
    const calls = aiClient.generateText.mock.calls;
    const firstCallSys = calls[0][1].systemInstruction;
    
    expect(firstCallSys).toContain('MODE: CREATE');
    expect(firstCallSys).toContain('Build the content strategically from scratch');
  });

  it('enforces global table limit (max 2)', async () => {
    setupMockData('CREATE_NEW_PAGE', 'blog');
    aiClient.generateText.mockResolvedValue('<table><tr><td>Table content</td></tr></table>');
    
    await processPhase1_4Job('proj-123', 'kw-123');
    
    const calls = aiClient.generateText.mock.calls;
    expect(calls.length).toBe(5); // 1 intro + 4 sections
    expect(calls[0][1].systemInstruction).toContain('0/2 tables');
    expect(calls[1][1].systemInstruction).toContain('1/2 tables');
    expect(calls[2][1].systemInstruction).toContain('MAXIMUM REACHED. DO NOT generate any <table>');
    expect(calls[3][1].systemInstruction).toContain('MAXIMUM REACHED. DO NOT generate any <table>');
  });

  it('enforces CTA limit for Blog (max 2)', async () => {
    setupMockData('CREATE_NEW_PAGE', 'blog');
    aiClient.generateText.mockResolvedValue('<div data-seo-cta="true"><a href="/">Link</a></div>');
    
    await processPhase1_4Job('proj-123', 'kw-123');
    
    const calls = aiClient.generateText.mock.calls;
    expect(calls[0][1].systemInstruction).toContain('0/2 CTAs');
    expect(calls[1][1].systemInstruction).toContain('1/2 CTAs');
    expect(calls[2][1].systemInstruction).toContain('MAXIMUM REACHED. DO NOT generate any <div data-seo-cta="true">');
  });

  it('enforces CTA limit for Service Page (max 3)', async () => {
    setupMockData('CREATE_NEW_PAGE', 'landing_page'); // Service Page
    aiClient.generateText.mockResolvedValue('<div data-seo-cta="true"><a href="/">Link</a></div>');
    
    await processPhase1_4Job('proj-123', 'kw-123');
    
    const calls = aiClient.generateText.mock.calls;
    expect(calls[0][1].systemInstruction).toContain('0/3 CTAs');
    expect(calls[1][1].systemInstruction).toContain('1/3 CTAs');
    expect(calls[2][1].systemInstruction).toContain('2/3 CTAs');
    expect(calls[3][1].systemInstruction).toContain('MAXIMUM REACHED. DO NOT generate any <div data-seo-cta="true">');
  });
});
