import express from "express";
import { evaluateSchema, toValidationError } from "./validation.js";
import { buildMessages } from "./prompt.js";
import { contentToText } from "./extractText.js";
import { parseEvaluation } from "./scoreParser.js";

const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`),
 * so tests use a fake and the real server passes one ChatGoogle instance.
 *
 * @param {{ model: { invoke: (messages: unknown[]) => Promise<unknown> }, logger?: Console }} deps
 */
export function createApp({ model, logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/interview/evaluate", async (req, res) => {
    // 1. Validate BEFORE any model call.
    const parsed = evaluateSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[interview] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }

    const started = Date.now();
    let text;
    try {
      const message = await model.invoke(buildMessages(parsed.data));
      const content = message !== null && typeof message === "object" ? message.content : message;
      text = contentToText(content).trim();
    } catch (err) {
      logger.error(`[interview] 502 upstream failure: ${firstLine(err)}`);
      return res.status(502).json({ error: "The AI service is unavailable right now. Please try again later." });
    }

    if (text === "") {
      logger.error("[interview] 502 model returned an empty answer");
      return res.status(502).json({ error: "The AI service returned an empty answer. Please try again." });
    }

    // 2. Enforce the output format in code instead of trusting the prompt.
    const check = parseEvaluation(text);
    if (!check.ok) {
      logger.error(`[interview] 502 unexpected format: ${check.reason}`);
      return res
        .status(502)
        .json({ error: "The AI service returned an answer in an unexpected format. Please try again." });
    }

    logger.info(`[interview] 200 score=${check.score} difficulty=${parsed.data.difficulty} took ${Date.now() - started} ms`);
    logger.info(`[interview] 200 response: ${JSON.stringify(text)}`);
    return res.status(200).json({ response: text });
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
    logger.error(`[interview] 500 unexpected error: ${firstLine(err)}`);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
