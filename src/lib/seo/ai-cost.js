import { AICosts } from './ai-costs.js';

/**
 * Calculates the estimated cost of an AI generation.
 * @param {Object} params
 * @param {string} params.provider
 * @param {string} params.model
 * @param {number} [params.inputTokens]
 * @param {number} [params.outputTokens]
 * @returns {Object} Cost calculation result
 */
export function calculateAICost({ provider, model, inputTokens, outputTokens }) {
  const providerPricing = AICosts[provider];
  if (!providerPricing) {
    return { costAvailable: false, inputCost: null, outputCost: null, totalCost: null, currency: null };
  }

  const modelPricing = providerPricing[model];
  if (!modelPricing) {
    return { costAvailable: false, inputCost: null, outputCost: null, totalCost: null, currency: null };
  }

  const parsedInput = typeof inputTokens === 'number' ? inputTokens : 0;
  const parsedOutput = typeof outputTokens === 'number' ? outputTokens : 0;

  const inputCost = (parsedInput / 1000000) * modelPricing.inputPer1M;
  const outputCost = (parsedOutput / 1000000) * modelPricing.outputPer1M;
  const totalCost = inputCost + outputCost;

  return {
    costAvailable: true,
    inputCost,
    outputCost,
    totalCost,
    currency: modelPricing.currency
  };
}
