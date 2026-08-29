import { GeminiProvider } from './gemini.js';
import { GroqProvider } from './groq.js';
import { OpenRouterProvider } from './openrouter.js';
import { routingConfig } from './routing.js';

export function getAIProviderName(options = {}) {
  // 1. Check explicit provider override
  if (options.provider) {
    return options.provider.toLowerCase();
  }

  // 2. Check routing by phase
  if (options.phase && routingConfig.phases[options.phase]) {
    return routingConfig.phases[options.phase];
  }

  // 3. Fallback to AI_PROVIDER env or gemini
  return (process.env.AI_PROVIDER || 'gemini').toLowerCase();
}

export function getAIProvider(providerNameArg) {
  const providerName = providerNameArg || process.env.AI_PROVIDER || 'gemini';

  switch (providerName.toLowerCase()) {
    case 'gemini':
      return GeminiProvider;
    case 'groq':
      return GroqProvider;
    case 'openrouter':
      return OpenRouterProvider;
    default:
      throw new Error(`Unsupported AI_PROVIDER: ${providerName}`);
  }
}

export function getAIProviderForRequest(options = {}) {
  const providerName = getAIProviderName(options);
  return getAIProvider(providerName);
}

