import express from "express";
import cors from "cors";
import { createLlmService } from "./services/llm.service.js";
import { createReviewService } from "./services/review.service.js";
import { createApiRouter } from "./routes/index.js";
import { HttpError, firstLine } from "./errors.js";

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`), so tests use
 * a fake and the real server passes one ChatGoogle instance. MongoDB must already be connected.
 *
 * @param {{ model: { invoke: (messages: unknown[]) => Promise<unknown> }, modelName?: string, clientOrigin?: string, logger?: Console }} deps
 */
export function createApp({ model, modelName = "unknown", clientOrigin, logger = console }) {
  const llm = createLlmService(model, logger);
  const reviewService = createReviewService({ llm, modelName, logger });

  const app = express();
  app.disable("x-powered-by");
  if (clientOrigin) app.use(cors({ origin: clientOrigin }));
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api", createApiRouter(reviewService));
  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
  app.use(errorHandler(logger));
  return app;
}

function bodyParserError(err) {
  if (err?.type === "entity.parse.failed") return { status: 400, error: "Request body must be valid JSON" };
  if (err?.type === "entity.too.large") return { status: 413, error: "Request body is too large" };
  return null;
}

/** Maps every error to a safe JSON body. Upstream/database text and stacks are logged (first line) but never sent. */
function errorHandler(logger) {
  return (err, _req, res, _next) => {
    const parsing = bodyParserError(err);
    if (parsing) return res.status(parsing.status).json({ error: parsing.error });

    if (err instanceof HttpError) {
      const body = err.details ? { error: err.message, details: err.details } : { error: err.message };
      return res.status(err.status).json(body);
    }

    logger.error(`[api] 500 unexpected error (${err?.name}): ${firstLine(err)}`);
    return res.status(500).json({ error: "Internal server error" });
  };
}
