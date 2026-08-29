import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as Phase1Post } from '../src/app/api/projects/[id]/keywords/[keywordId]/phase1/route';
import * as phase1Lib from '../src/lib/seo/phase1';
import { prisma } from '../src/lib/prisma';

// Mock the processPhase1Job so it doesn't actually run in the background during tests
vi.mock('../src/lib/seo/phase1', () => ({
  processPhase1Job: vi.fn().mockResolvedValue(true)
}));

// Mock prisma for route testing
vi.mock('../src/lib/prisma', () => ({
  prisma: {
    phase1Job: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn()
    }
  }
}));

describe('Phase Job Level 1 Idempotency', () => {
  const request = {};
  const params = { id: 'proj-1', keywordId: 'key-1' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('A. Same request + active job -> reuse active job, no duplicate worker', async () => {
    prisma.phase1Job.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      status: 'pending'
    });

    const response = await Phase1Post(request, { params });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.message || json.success).toBe(true);
    expect(json.jobId).toBe('job-1');

    // Worker MUST NOT be called
    expect(phase1Lib.processPhase1Job).not.toHaveBeenCalled();
    expect(prisma.phase1Job.update).not.toHaveBeenCalled();
  });

  it('B. Same keyword + completed old job -> creates/updates job to pending and runs worker (relies on cache)', async () => {
    prisma.phase1Job.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      status: 'completed'
    });

    prisma.phase1Job.update.mockResolvedValueOnce({
      id: 'job-1',
      status: 'pending'
    });

    const response = await Phase1Post(request, { params });
    const json = await response.json();

    expect(response.status).toBe(202);
    expect(json.jobId).toBe('job-1');

    // Worker MUST be called to evaluate Level 2 Cache dependencies
    expect(prisma.phase1Job.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: { status: 'pending', progress: 0, error_message: null }
    });
    expect(phase1Lib.processPhase1Job).toHaveBeenCalled();
  });
});
