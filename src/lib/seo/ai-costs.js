/**
 * Centralized pricing dictionary for AI providers and models.
 * Only exact, known models are configured here.
 * Prices are per 1,000,000 tokens.
 */
export const AICosts = {
  gemini: {
    'gemini-1.5-flash': {
      inputPer1M: 0.075,
      outputPer1M: 0.30,
      currency: 'USD'
    },
    'gemini-1.5-pro': {
      inputPer1M: 3.50,
      outputPer1M: 10.50,
      currency: 'USD'
    }
  },
  groq: {
    'llama3-8b-8192': {
      inputPer1M: 0.05,
      outputPer1M: 0.10,
      currency: 'USD'
    },
    'llama3-70b-8192': {
      inputPer1M: 0.59,
      outputPer1M: 0.79,
      currency: 'USD'
    },
    'mixtral-8x7b-32768': {
      inputPer1M: 0.27,
      outputPer1M: 0.27,
      currency: 'USD'
    }
  },
  openrouter: {
    'openrouter/free': {
      inputPer1M: 0.00,
      outputPer1M: 0.00,
      currency: 'USD'
    }
  }
};
