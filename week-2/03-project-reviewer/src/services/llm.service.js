import { contentToText } from "../extractText.js";
import { AiServiceError, firstLine } from "../errors.js";

/**
 * Reusable LLM service. `model` is any object with `invoke(messages)` (one ChatGoogle in production,
 * a fake in tests). It returns trimmed plain text, or throws AiServiceError (HTTP 502) so callers
 * never persist anything after a failed or empty model call.
 */
export function createLlmService(model, logger = console) {
  async function generateText(messages) {
    let message;
    const started = Date.now();
    logger.info(`[llm] invoking model (${messages.length} messages)`);
    try {
      message = await model.invoke(messages);
    } catch (err) {
      logger.error(`[llm] upstream failure: ${firstLine(err)}`);
      throw new AiServiceError();
    }
    const content = message !== null && typeof message === "object" ? message.content : message;
    const text = contentToText(content).trim();
    if (text === "") {
      logger.error("[llm] model returned an empty answer");
      throw new AiServiceError("The AI service returned an empty answer. Please try again.");
    }
    logger.info(`[llm] model answered ${text.length} chars in ${Date.now() - started} ms`);
    return text;
  }

  return { generateText };
}
