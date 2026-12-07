import { GoogleGenAI } from "@google/genai";

/**
 * Creates ONE reusable Gemini client (built at startup, not per request).
 * No temperature is set: Gemini 3 models are tuned for their default sampling.
 */
export function createGeminiClient({ apiKey, model }) {
  const ai = new GoogleGenAI({ apiKey });

  return {
    model,
    /** Returns only the generated text (the SDK's `text` getter skips thought parts). */
    async generateText({ systemInstruction, prompt }) {
      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { systemInstruction },
      });
      return result.text ?? "";
    },
  };
}
