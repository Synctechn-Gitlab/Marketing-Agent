import { GoogleGenAI } from '@google/genai';

let globalGeminiClient = null;

function getClient() {
  if (!globalGeminiClient) {
    globalGeminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return globalGeminiClient;
}

export const GeminiProvider = {
  validate: () => {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not set in the environment variables.');
    }
  },

  /**
   * Generates content using the Gemini API.
   *
   * @param {string} promptText - The prompt to send to the model.
   * @param {Object} options - Configuration options.
   * @returns {Promise<string>} - The raw text from the model.
   */
  generate: async (promptText, options = {}) => {
    const {
      model = 'gemini-3.6-flash',
      systemInstruction,
      temperature = 0.7,
      responseMimeType
    } = options;

    const ai = getClient();
    
    const config = { temperature };
    if (systemInstruction) config.systemInstruction = systemInstruction;
    if (responseMimeType) config.responseMimeType = responseMimeType;

    const response = await ai.models.generateContent({
      model,
      contents: promptText,
      config
    });

    return {
      text: response.text,
      metadata: {
        inputTokens: response.usageMetadata?.promptTokenCount || null,
        outputTokens: response.usageMetadata?.candidatesTokenCount || null,
        totalTokens: response.usageMetadata?.totalTokenCount || null
      }
    };
  }
};
