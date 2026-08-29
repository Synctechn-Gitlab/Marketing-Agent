import { getAIProvider, getAIProviderName, getAIProviderForRequest } from '../providers/ai/index.js';
import { routingConfig } from '../providers/ai/routing.js';
import { prisma } from '../prisma.js';
import { aiContext } from './ai-cache.js';
import { isWithinTokenBudget } from '../providers/ai/token-budget.js';

export function validateAIProvider() {
  const provider = getAIProvider();
  provider.validate();
}

function isTokenLimitError(error) {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const code = (error.code || error.name || '').toLowerCase();
  
  const is413 = error.status === 413;
  const hasRateLimitCode = code === 'rate_limit_exceeded';
  const hasKeywords = msg.includes('tokens per minute') || 
                      msg.includes('tpm') || 
                      msg.includes('request too large') || 
                      msg.includes('reduce your message size');
                      
  if (is413 && (hasRateLimitCode || hasKeywords || msg.includes('too large'))) return true;
  if (hasRateLimitCode && hasKeywords) return true;
  
  return false;
}

/**
 * A shared wrapper to call Gemini with built-in retry and exponential backoff logic.
 *
 * @param {string} promptText - The prompt to send to the model.
 * @param {Object} options - Additional configuration options.
 * @param {string} options.model - The model to use (default: 'gemini-3.6-flash').
 * @param {string} options.systemInstruction - Optional system instruction.
 * @param {number} options.temperature - The temperature setting (default: 0.7).
 * @param {string} options.responseMimeType - Optional response MIME type (e.g., 'application/json').
 * @returns {Promise<string>} - The trimmed response text from the model.
 */
export async function generateText(promptText, options = {}) {
  const { phase, operation, ...providerOptions } = options;
  let activeProviderName = getAIProviderName(options);
  const attemptedProviders = new Set();
  let lastError = null;

  const resolveFallback = (currentProvider) => {
    const fb = routingConfig.fallbacks?.[currentProvider.toLowerCase()];
    if (Array.isArray(fb)) return fb.find(p => !attemptedProviders.has(p.toLowerCase()));
    return fb;
  };

  while (activeProviderName) {
    if (attemptedProviders.has(activeProviderName.toLowerCase())) {
      break;
    }
    attemptedProviders.add(activeProviderName.toLowerCase());

    const provider = getAIProvider(activeProviderName);
    
    let defaultModel = 'gemini-3.6-flash';
    if (activeProviderName === 'groq') {
      defaultModel = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    } else if (activeProviderName === 'openrouter') {
      defaultModel = process.env.OPENROUTER_MODEL || 'openrouter/free';
    }
    const modelName = providerOptions.model || defaultModel;

    let retries = 3;
    let delay = 2000;
    let fallbackTriggered = false;

    async function track(status, tokens, errorCode) {
      try {
        await prisma.aIUsage.create({
          data: {
            provider: activeProviderName,
            model: modelName,
            phase: phase || null,
            operation: operation || null,
            status,
            errorCode: errorCode || null,
            inputTokens: tokens?.inputTokens || null,
            outputTokens: tokens?.outputTokens || null,
            totalTokens: tokens?.totalTokens || null
          }
        });
      } catch (e) {
        console.error('Failed to track AI usage:', e);
      }
    }

    const budgetCheck = isWithinTokenBudget({ 
      provider: activeProviderName, 
      model: modelName, 
      promptText 
    });

    if (!budgetCheck.withinBudget) {
      await track('token_budget_exceeded', { inputTokens: budgetCheck.estimatedInputTokens }, 'TOKEN_BUDGET_EXCEEDED');
      const errMsg = `Token budget exceeded for ${activeProviderName}/${modelName}: estimated ${budgetCheck.estimatedInputTokens}, safe limit ${budgetCheck.safeInputTokens}`;
      console.warn(`[TokenBudgetGuard] ${errMsg}`);
      
      const budgetError = new Error(errMsg);
      budgetError.code = 'TOKEN_BUDGET_EXCEEDED';
      budgetError.status = 'token_budget_exceeded';
      lastError = budgetError;
      
      activeProviderName = resolveFallback(activeProviderName);
      continue;
    }


    while (retries > 0) {
      try {
        const { text, metadata } = await provider.generate(promptText, providerOptions);
        
        if (typeof providerOptions.validateFn === 'function') {
          await providerOptions.validateFn(text);
        }

        await track('success', metadata, null);

        // Record the actual successful provider in the AsyncLocalStorage context
        const store = aiContext?.getStore();
        if (store) {
          store.actualProvider = activeProviderName;
          store.actualModel = modelName;
        }

        return text.trim();
      } catch (error) {
        let status = 'failure';
        let errorCode = error.code || error.name || null;
        if (error.status === 429) status = 'rate_limit';
        if (error.message?.toLowerCase().includes('quota') || error.status === 403) status = 'quota_exceeded';
        if (error.status === 503 || error.message?.toLowerCase().includes('temporary service unavailable')) {
          status = 'service_unavailable';
        }

        let shouldImmediateFallback = false;
        if (isTokenLimitError(error)) {
          status = 'rate_limit'; // Treat token limit as retryable rate limit
          shouldImmediateFallback = true;
        }

        console.error(`AI Client Error (${activeProviderName}) (${retries} retries left):`, error.message);
        
        if (shouldImmediateFallback) {
          retries = 1; // Force the retry loop to exit immediately
        }

        retries--;
        lastError = error;

        const isFallbackTrigger = (status === 'rate_limit' || status === 'quota_exceeded' || status === 'service_unavailable');

        if (retries === 0) {
          await track(status, null, errorCode);
          if (isFallbackTrigger) {
            fallbackTriggered = true;
          }
          break; // break the inner retry loop
        }
        
        await track(status, null, errorCode);
        if (process.env.NODE_ENV !== 'test') {
          await new Promise(res => setTimeout(res, delay));
        }
        delay *= 2;
      }
    }

    if (fallbackTriggered) {
      activeProviderName = resolveFallback(activeProviderName);
    } else {
      break;
    }
  }

  throw lastError;
}
