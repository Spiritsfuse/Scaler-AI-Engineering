const PREVIEW_CHARS = 80;

const preview = (content) => String(content).replace(/\s+/g, " ").slice(0, PREVIEW_CHARS);

/**
 * Wraps a chat model so that, before every call, the role and first 80 characters of each message
 * are logged (DEBUG_TRACE=true). Never logs keys or full content. Use synthetic data only.
 */
export function withTrace(model, logger = console) {
  return {
    async invoke(messages) {
      logger.info(`[trace] model input: ${messages.length} message(s)`);
      messages.forEach((m, i) => logger.info(`[trace]   ${i + 1}. ${m.role}: ${JSON.stringify(preview(m.content))}`));
      return model.invoke(messages);
    },
  };
}
