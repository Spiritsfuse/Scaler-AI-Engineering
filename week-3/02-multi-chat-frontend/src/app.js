import express from "express";
import { chatSchema, idParamSchema, toValidationError } from "./validation.js";
import { buildMessages } from "./prompt.js";
import { replyText } from "./extractText.js";
import { createConversationStore } from "./conversationStore.js";

const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);
const shortId = (id) => (id.length > 12 ? `${id.slice(0, 8)}...` : id);

/** Calls the model; returns the trimmed text, or "" when the model gave nothing, or throws on upstream failure. */
async function askModel(model, messages) {
  return replyText(await model.invoke(messages));
}

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`),
 * so tests use a fake. The conversation store can be injected too.
 *
 * NOTE: this is a minimal copy of the Week 3 / 01 (milestone 1) memory design, included so this UI
 * milestone runs on its own. Milestone 1 is the folder graded for backend memory.
 */
export function createApp({ model, store = createConversationStore(), logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/api/tutor/chat", async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[tutor] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }
    const { conversationId, prompt } = parsed.data;

    const started = Date.now();
    const history = store.get(conversationId);
    let text;
    try {
      text = await askModel(model, buildMessages(history, prompt));
    } catch (err) {
      logger.error(`[tutor] 502 id=${shortId(conversationId)} upstream failure: ${firstLine(err)}`);
      return res.status(502).json({ error: "The AI service is unavailable right now. Please try again later." });
    }
    if (text === "") {
      logger.error(`[tutor] 502 id=${shortId(conversationId)} model returned an empty answer`);
      return res.status(502).json({ error: "The AI service returned an empty answer. Please try again." });
    }

    // Both messages are stored together, only now that a usable answer exists.
    store.appendTurn(conversationId, prompt, text);
    logger.info(
      `[tutor] 200 id=${conversationId} historySent=${history.length} messages, now stored=${history.length + 2}, took ${Date.now() - started} ms`
    );
    return res.status(200).json({ conversationId, response: text });
  });

  app.delete("/api/tutor/conversations/:id", (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) return res.status(400).json(toValidationError(parsed.error));
    const removed = store.delete(parsed.data.id);
    logger.info(`[tutor] 204 delete id=${parsed.data.id} removed=${removed}`);
    return res.status(204).end();
  });

  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));

  // Malformed JSON and oversized bodies are client errors, not server crashes.
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON" });
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });
    logger.error(`[tutor] 500 unexpected error: ${firstLine(err)}`);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
