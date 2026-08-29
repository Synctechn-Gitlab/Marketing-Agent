export const routingConfig = {
  phases: {
    '0': 'gemini',
    '1.1': 'gemini',
    '1.2': 'groq',
    '1.3': 'gemini',
    '1.4': 'groq'
  },
  fallbacks: {
    'groq': ['gemini', 'openrouter'],
    'gemini': ['groq', 'openrouter'],
    'openrouter': []
  }
};
