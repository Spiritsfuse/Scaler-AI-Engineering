import { contentToText } from "../extractText.js";
import { aiEmpty, aiUnavailable, firstLine } from "../errors.js";

/**
 * Reusable LLM layer. `model` is any object with `invoke(messages)` (a ChatGoogle instance, or a fake in tests).
 * `completeText` returns ONLY the final plain text: never the raw provider message or its metadata.
 * Provider failures become a 502 AppError; an empty answer is also a 502, so callers never save it.
 */
export function createLlmService(model, logger = console) {
  async function completeText(messages, label = "llm") {
    const started = Date.now();
    let text;
    try {
      const message = await model.invoke(messages);
      const content = message !== null && typeof message === "object" ? message.content : message;
      text = contentToText(content).trim();
    } catch (err) {
      logger.error(`[${label}] upstream failure: ${firstLine(err)}`);
      throw aiUnavailable();
    }
    if (text === "") {
      logger.error(`[${label}] model returned an empty answer`);
      throw aiEmpty();
    }
    logger.info(`[${label}] model answered in ${Date.now() - started} ms (${text.length} chars)`);
    return text;
  }
  return { completeText };
}
