import express from "express";
import { chatSchema, toValidationError } from "./validation.js";

/**
 * Builds the Express app around an injected agent (`ask(prompt, { authorizeWrite }) -> {text, toolCalls}`),
 * so tests can run with a fake model.
 */
export function createApp({ agent, logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/expenses/chat", async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[expenses] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }

    try {
      const { text } = await agent.ask(parsed.data.prompt, { authorizeWrite: parsed.data.authorizeWrite === true });
      if (!text) {
        logger.error("[expenses] 502 agent returned no final text");
        return res.status(502).json({ error: "The AI service returned an empty answer. Please try again." });
      }
      logger.info(`[expenses] 200 response: ${JSON.stringify(text)}`);
      return res.status(200).json({ response: text });
    } catch (err) {
      logger.error(`[expenses] 502 upstream failure: ${String(err?.message ?? err).split("\n")[0]}`);
      return res.status(502).json({ error: "The AI service is unavailable right now. Please try again later." });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));

  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must be valid JSON" });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large" });
    }
    logger.error(`[expenses] 500 unexpected error: ${err?.message ?? err}`);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
