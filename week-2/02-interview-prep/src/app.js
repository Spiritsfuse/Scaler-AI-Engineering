import express from "express";
import { createLlmService } from "./services/llm.service.js";
import { createApiRouter } from "./routes/index.js";
import { AppError, firstLine } from "./errors.js";

const TAG = "[interview-prep]";

/** Maps any error to a safe JSON response. Upstream and database error text never reaches the client. */
function createErrorHandler(logger) {
  return (err, _req, res, _next) => {
    if (err instanceof AppError) {
      logger.info(`${TAG} ${err.status} ${err.message}`);
      return res.status(err.status).json(err.payload ?? { error: err.message });
    }
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON" });
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });
    logger.error(`${TAG} 500 ${err?.name ?? "Error"}: ${firstLine(err)}`);
    return res.status(500).json({ error: "A database or server error occurred. Please try again later." });
  };
}

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`),
 * so tests use a fake and the real server passes one ChatGoogle instance. The mongoose connection is opened by the caller.
 */
export function createApp({ model, logger = console, corsOrigin }) {
  const app = express();
  app.disable("x-powered-by");
  if (corsOrigin) {
    app.use((_req, res, next) => {
      res.set({
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      });
      next();
    });
    app.options(/.*/, (_req, res) => res.sendStatus(204));
  }
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api", createApiRouter(createLlmService(model, logger)));

  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
  app.use(createErrorHandler(logger));
  return app;
}
