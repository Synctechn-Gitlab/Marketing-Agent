export const GroqProvider = {
  validate: () => {
    if (!process.env.GROQ_API_KEY) {
      throw new Error('GROQ_API_KEY is not set in the environment variables.');
    }
  },

  /**
   * Generates content using the Groq API.
   *
   * @param {string} promptText - The prompt to send to the model.
   * @param {Object} options - Configuration options.
   * @returns {Promise<Object>} - The raw text from the model and token usage.
   */
  generate: async (promptText, options = {}) => {
    const {
      model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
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

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.text();
      let status = response.status;
      let code;
      try {
        const parsed = JSON.parse(errorData);
        if (parsed?.error?.code) {
          code = parsed.error.code;
        }
      } catch (e) {
        // Ignore parsing errors for raw text responses
      }
      throw Object.assign(new Error(`Groq API Error: ${status} ${response.statusText} - ${errorData}`), { status, code });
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
