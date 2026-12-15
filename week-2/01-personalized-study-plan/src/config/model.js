import { ChatGoogle } from "@langchain/google";

/**
 * One reusable chat model for the life of the process. No temperature override: Gemini 3 is tuned for its
 * default sampling. maxRetries covers transient 429/503 responses.
 */
export function createChatModel({ model, apiKey }) {
  return new ChatGoogle({ model, apiKey, maxRetries: 2 });
}
