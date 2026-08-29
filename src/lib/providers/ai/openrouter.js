export const OpenRouterProvider = {
  validate: () => {
    if (!process.env.OPENROUTER_API_KEY) {
      throw new Error('OPENROUTER_API_KEY is not set in the environment variables.');
    }
  },

  /**
   * Generates content using the OpenRouter API.
   *
   * @param {string} promptText - The prompt to send to the model.
   * @param {Object} options - Configuration options.
   * @returns {Promise<Object>} - The raw text from the model and token usage.
   */
  generate: async (promptText, options = {}) => {
    const {
      model = process.env.OPENROUTER_MODEL || 'openrouter/free',
      systemInstruction,
      temperature = 0.7,
      responseMimeType
    } = options;

    const messages = [];

    if (systemInstruction) {
      messages.push({ role: 'system', content: systemInstruction });
    }

    messages.push({ role: 'user', content: promptText });

    const payload = {
      model,
      messages,
      temperature
    };

    if (responseMimeType === 'application/json') {
      payload.response_format = { type: 'json_object' };
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000', // Optional but good practice for OpenRouter
        'X-Title': 'SEO AI Agent'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.text();
      let status = response.status;
      throw Object.assign(new Error(`OpenRouter API Error: ${status} ${response.statusText} - ${errorData}`), { status });
    }

    const data = await response.json();
    
    return {
      text: data.choices[0]?.message?.content || '',
      metadata: {
        inputTokens: data.usage?.prompt_tokens || null,
        outputTokens: data.usage?.completion_tokens || null,
        totalTokens: data.usage?.total_tokens || null
      }
    };
  }
};
