import express from "express";
import { createChatController } from "./controllers/chatController.js";
import { createChatRouter } from "./routes/chatRoutes.js";

const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);

/** Maps known errors to HTTP responses. Upstream and database error text never reaches the client. */
function createErrorHandler(logger) {
  return (err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON" });
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });
    if (err?.name === "ValidationError" && err.payload) return res.status(400).json(err.payload);
    if (err?.name === "NotFoundError") return res.status(404).json({ error: err.message });
    if (err?.name === "ProviderError") {
      logger.error(`[tutor] 502 provider failure: ${firstLine(err)} (${firstLine(err.cause)})`);
      return res.status(502).json({ error: "The AI service is unavailable right now. Please try again later." });
    }
    logger.error(`[tutor] 500 database or internal error: ${firstLine(err)}`);
    return res.status(500).json({ error: "Internal server error" });
  };
}

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`),
 * so tests use a fake. Mongoose must already be connected (see db.js).
 */
export function createApp({ model, logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api", createChatRouter(createChatController({ model, logger })));
  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
  app.use(createErrorHandler(logger));
  return app;
}
