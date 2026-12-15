import { chatSchema, idParamSchema, toValidationError } from "../validation.js";
import { EmptyAnswerError, ProviderError, runTurn } from "../services/tutorService.js";

const UNAVAILABLE = { error: "The AI service is unavailable right now. Please try again later." };
const EMPTY = { error: "The AI service returned an empty answer. Please try again." };

export function createTutorController({ model, memory, logger }) {
  async function chat(req, res) {
    // Validate BEFORE any model call.
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[tutor] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }
    const { conversationId, prompt } = parsed.data;

    const started = Date.now();
    try {
      const response = await runTurn({ model, memory, conversationId, prompt });
      logger.info(`[tutor] 200 mode=${memory.name} took ${Date.now() - started} ms`);
      return res.status(200).json({ conversationId, response });
    } catch (err) {
      return sendFailure(res, err, logger);
    }
  }

  function clear(req, res) {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) return res.status(400).json(toValidationError(parsed.error));
    // Unknown id is not an error: clearing is idempotent, so 204 either way.
    memory.clear(parsed.data.id);
    logger.info("[tutor] 204 conversation cleared");
    return res.status(204).end();
  }

  return { chat, clear };
}

function sendFailure(res, err, logger) {
  if (err instanceof EmptyAnswerError) {
    logger.error("[tutor] 502 model returned an empty answer");
    return res.status(502).json(EMPTY);
  }
  if (err instanceof ProviderError) {
    logger.error(`[tutor] 502 upstream failure: ${err.message}`);
    return res.status(502).json(UNAVAILABLE);
  }
  throw err; // unexpected: handled by the Express error middleware as a 500
}
