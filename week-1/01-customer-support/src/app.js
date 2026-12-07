import express from "express";
import { supportReplySchema, toValidationError } from "./validation.js";

/**
 * Builds the Express app. The model call is injected (`generateReply`) so tests can
 * use a fake model and the real server can use Gemini.
 *
 * @param {{ generateReply: (input: {customerName: string, complaint: string, tone: string}) => Promise<string>, logger?: Console }} deps
 */
export function createApp({ generateReply, logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/support/reply", async (req, res) => {
    // 1. Validate BEFORE any paid model call.
    const parsed = supportReplySchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[support] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }

    // 2. Call the model; map any upstream problem to 502 with a generic message.
    const started = Date.now();
    try {
      const text = await generateReply(parsed.data);
      if (typeof text !== "string" || text.trim() === "") {
        logger.error("[support] 502 model returned an empty answer");
        return res.status(502).json({ error: "The AI service returned an empty answer. Please try again." });
      }
      logger.info(`[support] 200 tone=${parsed.data.tone} model call took ${Date.now() - started} ms`);
      logger.info(`[support] 200 response: ${JSON.stringify(text.trim())}`);
      return res.status(200).json({ response: text.trim() });
    } catch (err) {
      logger.error(`[support] 502 upstream failure: ${err?.message ?? err}`);
      return res.status(502).json({ error: "The AI service is unavailable right now. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));

  // Malformed JSON and oversized bodies are client errors, not server crashes.
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must be valid JSON" });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large" });
    }
    logger.error(`[support] 500 unexpected error: ${err?.message ?? err}`);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
