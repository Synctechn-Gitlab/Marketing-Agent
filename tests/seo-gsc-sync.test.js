import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runGscSync } from '../src/lib/seo/gsc-sync';
import { POST } from '../src/app/api/projects/[id]/gsc/sync/route';
import { prisma } from '../src/lib/prisma';
import * as gscClient from '../src/lib/seo/gsc';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findUnique: vi.fn() },
    gSCSyncJob: { create: vi.fn(), update: vi.fn() },
    googleSearchConsoleConnection: { findUnique: vi.fn(), update: vi.fn() },
    gSCSearchAnalytics: { upsert: vi.fn() },
    gSCSearchAnalyticsSiteWide: { upsert: vi.fn() },
    $transaction: vi.fn()
  }
}));

vi.mock('@/lib/seo/gsc', () => ({
  getAuthenticatedClient: vi.fn()
}));

describe('GSC Synchronization Layer (Dual-Sync)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('POST endpoint returns error if connection missing', async () => {
    prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj1' });
    prisma.googleSearchConsoleConnection.findUnique.mockResolvedValueOnce(null);

    const req = new Request('http://localhost/api', { method: 'POST', body: JSON.stringify({}) });
    const res = await POST(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toMatch(/does not have an active/);
  });

  it('POST endpoint creates job and returns jobId', async () => {
    vi.mock('@/lib/seo/gsc-sync', async (importOriginal) => {
      const actual = await importOriginal();
      return { ...actual, runGscSync: vi.fn(async () => {}) };
    });
    
    const { POST: localPOST } = await import('../src/app/api/projects/[id]/gsc/sync/route');

    prisma.project.findUnique.mockResolvedValueOnce({ id: 'proj1' });
    prisma.googleSearchConsoleConnection.findUnique.mockResolvedValueOnce({ 
      connection_status: 'connected', 
      gsc_property_id: 'sc-domain:example.com' 
    });
    prisma.gSCSyncJob.create.mockResolvedValueOnce({ id: 'job1' });

    const req = new Request('http://localhost/api', { method: 'POST', body: JSON.stringify({ type: 'incremental' }) });
    const res = await localPOST(req, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await res.json();

    expect(res.status).toBe(202);
    expect(json.job_id).toBe('job1');
  });

  it('runGscSync processes both site-wide and query-level syncs', async () => {
    const { runGscSync: actualRunGscSync } = await vi.importActual('@/lib/seo/gsc-sync');

    prisma.googleSearchConsoleConnection.findUnique.mockResolvedValueOnce({
      project_id: 'proj1',
      gsc_property_id: 'sc-domain:example.com',
      connection_status: 'connected'
    });

    const mockSiteWideRows = [{ keys: ['2023-01-01', 'https://example.com/'], clicks: 100, impressions: 1000, ctr: 0.1, position: 5 }];
    const mockQueryRows = [{ keys: ['2023-01-01', 'query', 'https://example.com/', 'usa', 'desktop'], clicks: 50, impressions: 500, ctr: 0.1, position: 5 }];

    const mockQuery = vi.fn()
      .mockResolvedValueOnce({ data: { rows: mockSiteWideRows } }) // Site-wide page 1 (length 1, stops)
      .mockResolvedValueOnce({ data: { rows: mockQueryRows } }); // Query-level page 1 (length 1, stops)

    gscClient.getAuthenticatedClient.mockResolvedValue({
      searchanalytics: { query: mockQuery }
    });

    prisma.$transaction.mockResolvedValue([]);

    await actualRunGscSync('proj1', 'job1', new Date('2023-01-01'), new Date('2023-01-02'));

    // Should call upsert for SiteWide once
    expect(prisma.gSCSearchAnalyticsSiteWide.upsert).toHaveBeenCalledTimes(1);
    
    // Should call upsert for QueryLevel once
    expect(prisma.gSCSearchAnalytics.upsert).toHaveBeenCalledTimes(1);
    
    expect(prisma.$transaction).toHaveBeenCalledTimes(2); // One for each chunk
    
    // Total synced rows = 1 (sitewide) + 1 (query) = 2
    expect(prisma.gSCSyncJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'completed', rows_synced: 2 })
      })
    );
  });

  it('runGscSync handles transaction timeout safely across dual-syncs', async () => {
    const { runGscSync: actualRunGscSync } = await vi.importActual('@/lib/seo/gsc-sync');

    prisma.googleSearchConsoleConnection.findUnique.mockResolvedValueOnce({
      project_id: 'proj1',
      gsc_property_id: 'sc-domain:example.com',
      connection_status: 'connected'
    });

    const mockRows = Array.from({ length: 1000 }, (_, i) => ({
      keys: ['2023-01-01', `page${i}`], clicks: 1, impressions: 10
    }));

    const mockQuery = vi.fn()
      .mockResolvedValueOnce({ data: { rows: mockRows } }) // Site-wide
      .mockResolvedValueOnce({ data: { rows: [] } }); // Empty query-level

    gscClient.getAuthenticatedClient.mockResolvedValue({
      searchanalytics: { query: mockQuery }
    });

    // Make the transaction fail
    prisma.$transaction
      .mockRejectedValueOnce(new Error('Transaction API error: timeout'));

    await actualRunGscSync('proj1', 'job1', new Date('2023-01-01'), new Date('2023-01-02'));

    expect(prisma.gSCSyncJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ 
          status: 'failed', 
          rows_synced: 0,
          error_message: expect.stringContaining('Failed: 1000') 
        })
      })
    );
  });
});
