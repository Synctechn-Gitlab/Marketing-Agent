import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  getAIUsageSummary, 
  getAIUsageByProvider, 
  getAIUsageByModel, 
  getAIUsageByPhase, 
  getAIUsageByOperation,
  getRecentAIUsage
} from '../src/lib/seo/ai-analytics.js';

let mockUsage = [];

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    aIUsage: {
      create: vi.fn().mockImplementation(async ({ data }) => {
        mockUsage.push(data);
        return data;
      }),
      createMany: vi.fn().mockImplementation(async ({ data }) => {
        mockUsage.push(...data);
        return { count: data.length };
      }),
      deleteMany: vi.fn().mockImplementation(async () => {
        mockUsage = [];
        return { count: 0 };
      }),
      groupBy: vi.fn().mockImplementation(async ({ by, where, _count, _sum }) => {
        // Simple in-memory group by
        const groups = {};
        const getVal = (obj, path) => obj[path] || null;
        
        let filteredUsage = mockUsage;
        if (where?.createdAt?.gte && where?.createdAt?.lte) {
          const start = new Date(where.createdAt.gte).getTime();
          const end = new Date(where.createdAt.lte).getTime();
          filteredUsage = mockUsage.filter(u => {
            const t = u.createdAt ? new Date(u.createdAt).getTime() : start;
            return t >= start && t <= end;
          });
        }
        
        for (const row of filteredUsage) {
          const key = by.map(f => row[f] || 'unknown').join('|');
          if (!groups[key]) {
            groups[key] = { _count: { _all: 0 }, _sum: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } };
            by.forEach(f => {
              groups[key][f] = row[f] || null;
            });
          }
          groups[key]._count._all++;
          if (row.inputTokens) groups[key]._sum.inputTokens += row.inputTokens;
          if (row.outputTokens) groups[key]._sum.outputTokens += row.outputTokens;
          if (row.totalTokens) groups[key]._sum.totalTokens += row.totalTokens;
        }
        return Object.values(groups);
      }),
      findMany: vi.fn().mockImplementation(async ({ where, take }) => {
        let filteredUsage = mockUsage;
        if (where?.createdAt?.gte && where?.createdAt?.lte) {
          const start = new Date(where.createdAt.gte).getTime();
          const end = new Date(where.createdAt.lte).getTime();
          filteredUsage = mockUsage.filter(u => {
            const t = u.createdAt ? new Date(u.createdAt).getTime() : start;
            return t >= start && t <= end;
          });
        }
        return filteredUsage.slice(0, take || 100);
      })
    },
    $disconnect: vi.fn()
  }
}));

describe('AI Analytics Service', () => {

  beforeEach(() => {
    mockUsage = [];
  });



  it('1. Empty usage table returns zeroed summary', async () => {
    const summary = await getAIUsageSummary();
    expect(summary.totalRequests).toBe(0);
    expect(summary.successfulRequests).toBe(0);
    expect(summary.totalCost).toBe(0);
    expect(summary.costAvailable).toBe(true);
  });

  it('2, 3, 4, 5, 6, 7, 8, 17, 19. Aggregates tokens, statuses, and costs for multiple providers', async () => {
    // 2 successful Gemini (configured model), 1 failed, 1 rate limit, 1 quota_exceeded
    mockUsage.push(
        { provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', inputTokens: 1000000, outputTokens: 1000000, totalTokens: 2000000, phase: '0', operation: 'analyze_keyword' },
        { provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', inputTokens: 500000, outputTokens: 500000, totalTokens: 1000000, phase: '0', operation: 'analyze_keyword' },
        { provider: 'gemini', model: 'gemini-1.5-flash', status: 'failure', inputTokens: 1000, outputTokens: 0, totalTokens: 1000, phase: '1', operation: 'generate_section' },
        { provider: 'gemini', model: 'gemini-1.5-flash', status: 'rate_limit', inputTokens: 0, outputTokens: 0, totalTokens: 0, phase: '0', operation: 'analyze_keyword' },
        { provider: 'gemini', model: 'gemini-1.5-flash', status: 'quota_exceeded', inputTokens: 0, outputTokens: 0, totalTokens: 0, phase: '0', operation: 'analyze_keyword' },
        // 1 successful Groq
        { provider: 'groq', model: 'llama3-8b-8192', status: 'success', inputTokens: 2000000, outputTokens: 2000000, totalTokens: 4000000, phase: '1.2', operation: 'competitor_analysis' }
    );

    const summary = await getAIUsageSummary();
    
    // Status counts
    expect(summary.totalRequests).toBe(6);
    expect(summary.successfulRequests).toBe(3);
    expect(summary.failedRequests).toBe(1);
    expect(summary.rateLimits).toBe(1);
    expect(summary.quotaExceeded).toBe(1);

    // Token aggregations
    expect(summary.totalInputTokens).toBe(3501000);
    expect(summary.totalOutputTokens).toBe(3500000);
    expect(summary.totalTokens).toBe(7001000);

    // Cost calculation
    // Gemini 1.5 flash: $0.075/M input, $0.30/M output -> 1.5M in = $0.1125, 1.5M out = $0.45, total = $0.5625 (ignoring the 1k tokens for simplicity roughly)
    // Wait, let's precisely calculate:
    // Gemini input = 1,501,000 = $0.112575
    // Gemini output = 1,500,000 = $0.45
    // Gemini total = $0.562575
    // Groq 8b: $0.05/M input, $0.10/M output -> 2M in = $0.10, 2M out = $0.20, total = $0.30
    // Grand total: $0.862575
    expect(summary.totalCost).toBeCloseTo(0.862575, 4);
    expect(summary.costAvailable).toBe(true);
  });

  it('9. Provider grouping', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success' });
    mockUsage.push({ provider: 'groq', model: 'llama3-8b-8192', status: 'success' });

    const providers = await getAIUsageByProvider();
    expect(providers['gemini'].requests).toBe(1);
    expect(providers['groq'].requests).toBe(1);
  });

  it('10. Model grouping', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success' });
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-pro', status: 'success' });

    const models = await getAIUsageByModel();
    const flash = models.find(m => m.model === 'gemini-1.5-flash');
    const pro = models.find(m => m.model === 'gemini-1.5-pro');

    expect(flash.requests).toBe(1);
    expect(pro.requests).toBe(1);
  });

  it('11. Phase grouping', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', phase: '0' });
    mockUsage.push({ provider: 'groq', model: 'llama3-8b-8192', status: 'success', phase: '1.2' });

    const phases = await getAIUsageByPhase();
    expect(phases.find(p => p.phase === '0').requests).toBe(1);
    expect(phases.find(p => p.phase === '1.2').requests).toBe(1);
  });

  it('12. Operation grouping', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', operation: 'analyze_keyword' });
    
    const ops = await getAIUsageByOperation();
    expect(ops.find(o => o.operation === 'analyze_keyword').requests).toBe(1);
  });

  it('13. Date filtering handles ranges appropriately', async () => {
    // Create one in past, one today
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 10) }); // 10 days ago
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', createdAt: new Date() });

    const todaySummary = await getAIUsageSummary({ period: 'today' });
    expect(todaySummary.totalRequests).toBe(1);

    const monthSummary = await getAIUsageSummary({ period: '30d' });
    expect(monthSummary.totalRequests).toBe(2);

    const customSummary = await getAIUsageSummary({ startDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 15).toISOString(), endDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString() });
    expect(customSummary.totalRequests).toBe(1); // the 10 days ago one
  });

  it('14, 15, 18. Unknown provider/model and pricing does not crash and correctly sets costAvailable', async () => {
    mockUsage.push({ provider: 'fake_provider', model: 'fake_model', status: 'success', inputTokens: 100, outputTokens: 100 });
    
    const summary = await getAIUsageSummary();
    expect(summary.totalRequests).toBe(1);
    expect(summary.costAvailable).toBe(false);
    expect(summary.totalCost).toBe(null);

    const providers = await getAIUsageByProvider();
    expect(providers['fake_provider'].estimatedCost).toBe(null);
  });

  it('16. Missing token metadata is treated as zero', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success' }); // no tokens
    const summary = await getAIUsageSummary();
    
    expect(summary.totalTokens).toBe(0);
    expect(summary.totalCost).toBe(0);
    expect(summary.costAvailable).toBe(true);
  });

  it('20. Fallback attempts are counted correctly as distinct attempts', async () => {
    // E.g. Gemini hits rate limit, then Groq succeeds
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'rate_limit' });
    mockUsage.push({ provider: 'groq', model: 'llama3-8b-8192', status: 'success', inputTokens: 100, outputTokens: 100 });

    const summary = await getAIUsageSummary();
    expect(summary.totalRequests).toBe(2);
    expect(summary.rateLimits).toBe(1);
    expect(summary.successfulRequests).toBe(1);
  });

  it('21. getRecentAIUsage fetches raw usage logs properly', async () => {
    mockUsage.push({ provider: 'gemini', model: 'gemini-1.5-flash', status: 'success', inputTokens: 1000, outputTokens: 500, createdAt: new Date() });
    const recent = await getRecentAIUsage();
    expect(recent.length).toBe(1);
    expect(recent[0].provider).toBe('gemini');
    expect(recent[0].inputTokens).toBe(1000);
    expect(recent[0].costAvailable).toBe(true);
  });
});
