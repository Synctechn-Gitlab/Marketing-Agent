import { prisma } from '../prisma.js';
import { calculateAICost } from './ai-cost.js';
import { AIQuotas } from './ai-quotas.js';

function getDateFilter(options) {
  const { period, startDate, endDate } = options || {};
  let start, end;
  
  if (startDate && endDate) {
    start = new Date(startDate);
    end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
  } else {
    end = new Date();
    start = new Date();
    if (period === '7d') {
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
    } else if (period === '30d') {
      start.setDate(start.getDate() - 30);
      start.setHours(0, 0, 0, 0);
    } else {
      // default 'today'
      start.setHours(0, 0, 0, 0);
    }
  }
  return { 
    where: { createdAt: { gte: start, lte: end } },
    period: { start, end }
  };
}

/**
 * Core function to group by given fields and sum tokens/counts.
 * Always groups by provider and model to ensure accurate cost calculation.
 */
async function fetchAggregatedUsage(where, additionalGroupFields = []) {
  const byFields = Array.from(new Set(['provider', 'model', 'status', ...additionalGroupFields]));
  
  const results = await prisma.aIUsage.groupBy({
    by: byFields,
    where,
    _count: {
      _all: true
    },
    _sum: {
      inputTokens: true,
      outputTokens: true,
      totalTokens: true
    }
  });

  return results;
}

export async function getAIUsageSummary(options = {}) {
  const { where, period } = getDateFilter(options);
  const rawGrouped = await fetchAggregatedUsage(where);

  const summary = {
    period,
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    rateLimits: 0,
    quotaExceeded: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    totalCost: 0,
    currency: 'USD',
    costAvailable: true
  };

  // Intermediate costs by model to avoid duplicate cost calculations per status
  const costMap = new Map(); // key: provider_model -> { inputTokens, outputTokens }

  for (const row of rawGrouped) {
    const count = row._count._all;
    summary.totalRequests += count;

    if (row.status === 'success') summary.successfulRequests += count;
    else if (row.status === 'rate_limit') summary.rateLimits += count;
    else if (row.status === 'quota_exceeded') summary.quotaExceeded += count;
    else summary.failedRequests += count;

    summary.totalInputTokens += row._sum.inputTokens || 0;
    summary.totalOutputTokens += row._sum.outputTokens || 0;
    summary.totalTokens += row._sum.totalTokens || 0;

    const pmKey = `${row.provider}_${row.model}`;
    if (!costMap.has(pmKey)) {
      costMap.set(pmKey, { provider: row.provider, model: row.model, input: 0, output: 0 });
    }
    const cData = costMap.get(pmKey);
    cData.input += row._sum.inputTokens || 0;
    cData.output += row._sum.outputTokens || 0;
  }

  let anyCostMissing = false;
  for (const cData of costMap.values()) {
    const costCalc = calculateAICost({
      provider: cData.provider,
      model: cData.model,
      inputTokens: cData.input,
      outputTokens: cData.output
    });
    if (!costCalc.costAvailable) {
      anyCostMissing = true;
    } else {
      summary.totalCost += costCalc.totalCost;
    }
  }

  summary.costAvailable = costMap.size > 0 ? !anyCostMissing : true;
  if (!summary.costAvailable) {
    summary.totalCost = null;
    summary.currency = null;
  }

  return summary;
}

export async function getAIUsageByProvider(options = {}) {
  const { where } = getDateFilter(options);
  const rawGrouped = await fetchAggregatedUsage(where);
  
  const providers = {};

  for (const row of rawGrouped) {
    if (!providers[row.provider]) {
      providers[row.provider] = {
        requests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        rateLimits: 0,
        quotaExceeded: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        _costMissing: false
      };
    }
    const p = providers[row.provider];
    const count = row._count._all;
    
    p.requests += count;
    if (row.status === 'success') p.successfulRequests += count;
    else if (row.status === 'rate_limit') p.rateLimits += count;
    else if (row.status === 'quota_exceeded') p.quotaExceeded += count;
    else p.failedRequests += count;

    p.inputTokens += row._sum.inputTokens || 0;
    p.outputTokens += row._sum.outputTokens || 0;
    p.totalTokens += row._sum.totalTokens || 0;

    const costCalc = calculateAICost({
      provider: row.provider,
      model: row.model,
      inputTokens: row._sum.inputTokens || 0,
      outputTokens: row._sum.outputTokens || 0
    });

    if (costCalc.costAvailable) {
      p.estimatedCost += costCalc.totalCost;
    } else {
      p._costMissing = true;
    }
  }

  for (const k in providers) {
    if (providers[k]._costMissing) {
      providers[k].estimatedCost = null;
    }
    delete providers[k]._costMissing;
  }

  return providers;
}

export async function getAIUsageByModel(options = {}) {
  const { where } = getDateFilter(options);
  const rawGrouped = await fetchAggregatedUsage(where);
  
  const models = {};

  for (const row of rawGrouped) {
    const key = `${row.provider}:${row.model}`;
    if (!models[key]) {
      models[key] = {
        provider: row.provider,
        model: row.model,
        requests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        rateLimits: 0,
        quotaExceeded: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        _costMissing: false
      };
    }
    const m = models[key];
    const count = row._count._all;
    
    m.requests += count;
    if (row.status === 'success') m.successfulRequests += count;
    else if (row.status === 'rate_limit') m.rateLimits += count;
    else if (row.status === 'quota_exceeded') m.quotaExceeded += count;
    else m.failedRequests += count;

    m.inputTokens += row._sum.inputTokens || 0;
    m.outputTokens += row._sum.outputTokens || 0;
    m.totalTokens += row._sum.totalTokens || 0;
  }

  return Object.values(models).map(m => {
    const costCalc = calculateAICost({
      provider: m.provider,
      model: m.model,
      inputTokens: m.inputTokens,
      outputTokens: m.outputTokens
    });
    
    if (costCalc.costAvailable) {
      m.estimatedCost = costCalc.totalCost;
    } else {
      m.estimatedCost = null;
    }
    delete m._costMissing;
    return m;
  });
}

export async function getAIUsageByPhase(options = {}) {
  const { where } = getDateFilter(options);
  const rawGrouped = await fetchAggregatedUsage(where, ['phase']);
  
  const phases = {};

  for (const row of rawGrouped) {
    const phaseKey = row.phase || 'unknown';
    if (!phases[phaseKey]) {
      phases[phaseKey] = {
        phase: phaseKey,
        requests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        rateLimits: 0,
        quotaExceeded: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        _costMissing: false
      };
    }
    const p = phases[phaseKey];
    const count = row._count._all;
    
    p.requests += count;
    if (row.status === 'success') p.successfulRequests += count;
    else if (row.status === 'rate_limit') p.rateLimits += count;
    else if (row.status === 'quota_exceeded') p.quotaExceeded += count;
    else p.failedRequests += count;

    p.inputTokens += row._sum.inputTokens || 0;
    p.outputTokens += row._sum.outputTokens || 0;
    p.totalTokens += row._sum.totalTokens || 0;

    const costCalc = calculateAICost({
      provider: row.provider,
      model: row.model,
      inputTokens: row._sum.inputTokens || 0,
      outputTokens: row._sum.outputTokens || 0
    });

    if (costCalc.costAvailable) {
      p.estimatedCost += costCalc.totalCost;
    } else {
      p._costMissing = true;
    }
  }

  return Object.values(phases).map(p => {
    if (p._costMissing) p.estimatedCost = null;
    delete p._costMissing;
    return p;
  });
}

export async function getAIUsageByOperation(options = {}) {
  const { where } = getDateFilter(options);
  const rawGrouped = await fetchAggregatedUsage(where, ['operation']);
  
  const operations = {};

  for (const row of rawGrouped) {
    const opKey = row.operation || 'unknown';
    if (!operations[opKey]) {
      operations[opKey] = {
        operation: opKey,
        requests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        rateLimits: 0,
        quotaExceeded: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        _costMissing: false
      };
    }
    const o = operations[opKey];
    const count = row._count._all;
    
    o.requests += count;
    if (row.status === 'success') o.successfulRequests += count;
    else if (row.status === 'rate_limit') o.rateLimits += count;
    else if (row.status === 'quota_exceeded') o.quotaExceeded += count;
    else o.failedRequests += count;

    o.inputTokens += row._sum.inputTokens || 0;
    o.outputTokens += row._sum.outputTokens || 0;
    o.totalTokens += row._sum.totalTokens || 0;

    const costCalc = calculateAICost({
      provider: row.provider,
      model: row.model,
      inputTokens: row._sum.inputTokens || 0,
      outputTokens: row._sum.outputTokens || 0
    });

    if (costCalc.costAvailable) {
      o.estimatedCost += costCalc.totalCost;
    } else {
      o._costMissing = true;
    }
  }

  return Object.values(operations).map(o => {
    if (o._costMissing) o.estimatedCost = null;
    delete o._costMissing;
    return o;
  });
}

export async function getRecentAIUsage(options = {}) {
  const { where } = getDateFilter(options);
  const limit = options.limit || 100;
  
  const recent = await prisma.aIUsage.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      createdAt: true,
      provider: true,
      model: true,
      phase: true,
      operation: true,
      status: true,
      errorCode: true,
      inputTokens: true,
      outputTokens: true,
      totalTokens: true
    }
  });

  return recent.map(row => {
    const costCalc = calculateAICost({
      provider: row.provider,
      model: row.model,
      inputTokens: row.inputTokens || 0,
      outputTokens: row.outputTokens || 0
    });
    return {
      ...row,
      estimatedCost: costCalc.costAvailable ? costCalc.totalCost : null,
      costAvailable: costCalc.costAvailable
    };
  });
}

export async function getTodayQuotas() {
  const { where } = getDateFilter({ period: 'today' });
  const rawGrouped = await fetchAggregatedUsage(where);
  
  const quotas = {
    gemini: { used: 0, limit: AIQuotas.gemini.dailyRequests },
    groq: { used: 0, limit: AIQuotas.groq.dailyRequests },
    openrouter: { used: 0, limit: AIQuotas.openrouter.dailyRequests }
  };
  
  for (const row of rawGrouped) {
    if (quotas[row.provider]) {
      quotas[row.provider].used += row._count._all;
    }
  }
  
  return quotas;
}
