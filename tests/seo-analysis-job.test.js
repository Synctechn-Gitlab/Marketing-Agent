import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { POST as createAnalysisJob, GET as getAnalysisJob } from '../src/app/api/projects/[id]/keywords/[keywordId]/analysis-job/route';
import { startMockAnalysisJob } from '../src/lib/seo/analysis-job';

// Mock dependencies
vi.mock('@/lib/prisma', () => ({
  prisma: {
    keyword: { findUnique: vi.fn() },
    analysisJob: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() }
  }
}));

vi.mock('@/lib/seo/analysis-job', () => ({
  startMockAnalysisJob: vi.fn().mockResolvedValue()
}));

describe('Analysis Job Creation (Step 07)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an analysis job successfully if no active job exists', async () => {
    prisma.keyword.findUnique.mockResolvedValueOnce({ id: 'kw1', project_id: 'proj1' });
    prisma.analysisJob.findFirst.mockResolvedValueOnce(null); // No active jobs

    const mockJob = { id: 'job1', status: 'pending', current_step: 'Initializing job...', progress: 0 };
    prisma.analysisJob.create.mockResolvedValueOnce(mockJob);

    const req = new Request('http://localhost', { method: 'POST' });
    const res = await createAnalysisJob(req, { params: Promise.resolve({ id: 'proj1', keywordId: 'kw1' }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.id).toBe('job1');
    expect(json.status).toBe('pending');
    expect(prisma.analysisJob.create).toHaveBeenCalled();
    expect(startMockAnalysisJob).toHaveBeenCalledWith('job1');
  });

  it('prevents creating multiple analysis jobs concurrently', async () => {
    prisma.keyword.findUnique.mockResolvedValueOnce({ id: 'kw1', project_id: 'proj1' });
    prisma.analysisJob.findFirst.mockResolvedValueOnce({ id: 'job1', status: 'analyzing' }); // Active job exists

    const req = new Request('http://localhost', { method: 'POST' });
    const res = await createAnalysisJob(req, { params: Promise.resolve({ id: 'proj1', keywordId: 'kw1' }) });
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe('An analysis is already in progress for this keyword');
    expect(prisma.analysisJob.create).not.toHaveBeenCalled();
    expect(startMockAnalysisJob).not.toHaveBeenCalled();
  });

  it('retrieves the latest analysis job status', async () => {
    const mockJob = { id: 'job1', status: 'analyzing', progress: 60 };
    prisma.analysisJob.findFirst.mockResolvedValueOnce(mockJob);

    const req = new Request('http://localhost', { method: 'GET' });
    const res = await getAnalysisJob(req, { params: Promise.resolve({ id: 'proj1', keywordId: 'kw1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.progress).toBe(60);
    expect(json.status).toBe('analyzing');
    expect(prisma.analysisJob.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { keyword_id: 'kw1', project_id: 'proj1' }
    }));
  });
});
