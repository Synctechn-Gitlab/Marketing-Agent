import crypto from 'crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma } from '@/lib/prisma';
import { getAIProviderName } from '../providers/ai/index.js';

export const aiContext = new AsyncLocalStorage();

export const AI_CACHE_TTL = {
  keyword_analysis: 30,
  content_strategy: 30,
  topic_recommendation: 14,
  phase1_1: 30,
  phase1_2: 14,
  phase1_3: 30
};

export function buildCacheKey(parts) {
  const rawKey = parts.filter(p => p !== undefined && p !== null).join('|');
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export async function getCachedResult(cacheKey, expectedProvider = null) {
  try {
    const cache = await prisma.aICache.findUnique({
      where: { cacheKey }
    });

    if (!cache) return null;

    if (expectedProvider && cache.provider && cache.provider.toLowerCase() !== expectedProvider.toLowerCase()) {
      return null;
    }

    if (cache.expiresAt && new Date() > cache.expiresAt) {
      return null;
    }

    return cache.result;
  } catch (error) {
    console.error('AI Cache Read Error:', error);
    return null; // Database error should not crash the flow
  }
}

export async function setCachedResult({ cacheKey, provider, model, operation, phase, result, ttlDays }) {
  try {
    let expiresAt = null;
    if (ttlDays) {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + ttlDays);
    }

    await prisma.aICache.upsert({
      where: { cacheKey },
      update: {
        provider: provider || 'unknown',
        model: model || 'unknown',
        result,
        expiresAt,
        updatedAt: new Date()
      },
      create: {
        cacheKey,
        provider: provider || 'unknown',
        model: model || 'unknown',
        operation,
        phase,
        result,
        expiresAt
      }
    });
  } catch (error) {
    console.error('AI Cache Write Error:', error);
  }
}

export async function checkCacheOrGenerate({ cacheKey, operation, phase, ttlDays, forceBypass }, generateFn) {
  const providerName = getAIProviderName({ phase, operation });

  if (!forceBypass && cacheKey) {
    const cachedResult = await getCachedResult(cacheKey, providerName);
    if (cachedResult) {
      return cachedResult;
    }
  }

  let finalProviderName = providerName;
  let finalModelName = providerName.toLowerCase() === 'groq' ? (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile') : 'gemini-3.6-flash';

  const result = await aiContext.run({}, async () => {
    const res = await generateFn();
    const store = aiContext.getStore();
    if (store?.actualProvider) {
      finalProviderName = store.actualProvider;
      finalModelName = store.actualModel;
    }
    return res;
  });

  if (!forceBypass && cacheKey) {
    await setCachedResult({
      cacheKey,
      provider: finalProviderName,
      model: finalModelName,
      operation,
      phase: phase || null,
      result,
      ttlDays
    });
  }

  return result;
}
