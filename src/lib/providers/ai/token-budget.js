export function estimateTokens(text) {
  if (!text) return 0;
  // A conservative estimate: 1 token ≈ 3.5 characters for English text.
  return Math.ceil(text.length / 3.5);
}

const TOKEN_BUDGETS = {
  groq: {
    'openai/gpt-oss-20b': 6500,
    default: 6500
  },
  openrouter: {
    'openrouter/free': 4000,
    default: 4000
  },
  gemini: {
    default: 1000000 // Gemini typically has a very large context window
  },
  default: {
    default: 4000 // Conservative fallback for unknown providers
  }
};

export function getTokenBudget({ provider, model }) {
  const p = (provider || '').toLowerCase();
  const m = (model || '').toLowerCase();

  const providerBudgets = TOKEN_BUDGETS[p] || TOKEN_BUDGETS.default;
  return providerBudgets[m] || providerBudgets.default;
}

export function isWithinTokenBudget({ provider, model, promptText }) {
  const estimatedInputTokens = estimateTokens(promptText);
  const safeInputTokens = getTokenBudget({ provider, model });
  
  return {
    withinBudget: estimatedInputTokens <= safeInputTokens,
    estimatedInputTokens,
    safeInputTokens,
    remainingTokens: Math.max(0, safeInputTokens - estimatedInputTokens)
  };
}
