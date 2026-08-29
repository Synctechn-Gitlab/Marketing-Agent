import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '../src/app/api/projects/[id]/gsc/analytics/route';
import { prisma } from '../src/lib/prisma';
import { NextResponse } from 'next/server';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    gSCSearchAnalytics: { findMany: vi.fn() },
    gSCSearchAnalyticsSiteWide: { findMany: vi.fn() }
  }
}));

describe('GSC Analytics and Opportunities API (Dual-Sync)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns empty data structure when no rows exist', async () => {
    prisma.gSCSearchAnalyticsSiteWide.findMany.mockResolvedValueOnce([]);
    prisma.gSCSearchAnalytics.findMany.mockResolvedValueOnce([]);

    const req = new Request('http://localhost/api?days=30', { method: 'GET' });
    const res = await GET(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.normalizedData.length).toBe(0);
    expect(json.siteWideSummary.clicks).toBe(0);
    expect(json.seoIntelligence.clicks).toBe(0);
    expect(json.opportunities.length).toBe(0);
  });

  it('separates site-wide summary from seo intelligence', async () => {
    // Site-wide data includes ALL clicks
    prisma.gSCSearchAnalyticsSiteWide.findMany.mockResolvedValueOnce([
      { page: 'https://example.com/', clicks: 177, impressions: 12700, ctr: 0.014, position: 19.5, date: new Date() }
    ]);

    // Query-level data only has non-anonymous queries
    prisma.gSCSearchAnalytics.findMany.mockResolvedValueOnce([
      {
        query: 'seo services',
        page: 'https://example.com/',
        clicks: 71,
        impressions: 10462,
        ctr: 0.0068,
        position: 20.4,
        country: 'usa',
        device: 'desktop',
        date: new Date()
      }
    ]);

    const req = new Request('http://localhost/api?days=30', { method: 'GET' });
    const res = await GET(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    
    // Check dual summaries
    expect(json.siteWideSummary.clicks).toBe(177);
    expect(json.siteWideSummary.impressions).toBe(12700);
    expect(json.seoIntelligence.clicks).toBe(71);
    expect(json.seoIntelligence.impressions).toBe(10462);

    // Ensure query-level data generates opportunities correctly (POOR CTR)
    const opp = json.opportunities.find(o => o.type === 'POOR_CTR' && o.target === 'seo services');
    expect(opp).toBeDefined();
    expect(opp.level).toBe('query');
  });

  it('identifies STRIKING_DISTANCE opportunity from query data', async () => {
    prisma.gSCSearchAnalyticsSiteWide.findMany.mockResolvedValueOnce([]);
    prisma.gSCSearchAnalytics.findMany.mockResolvedValueOnce([
      {
        query: 'best seo tools',
        page: 'https://example.com/tools',
        clicks: 5,
        impressions: 150,
        ctr: 0.033,
        position: 5.0,
        country: 'usa',
        device: 'desktop',
        date: new Date()
      }
    ]);

    const req = new Request('http://localhost/api?days=30', { method: 'GET' });
    const res = await GET(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    const opp = json.opportunities.find(o => o.type === 'STRIKING_DISTANCE');
    expect(opp).toBeDefined();
    expect(opp.metrics.position).toBe(5.0);
  });
});
