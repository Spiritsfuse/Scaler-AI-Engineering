import express from "express";
import { createTutorController } from "./controllers/tutorController.js";
import { createTutorRouter } from "./routes/tutorRoutes.js";
import { createMemoryStage } from "./services/memoryStage.js";

const firstLine = (err) => String(err?.message ?? err).split("\n")[0].slice(0, 300);

/**
 * Builds the Express app. The chat model and the memory stage are injected, so tests use a fake model
 * and a fresh memory per app. Defaults to the production stage (Map).
 *
 * @param {{ model: { invoke: (messages: unknown[]) => Promise<unknown> }, memory?: object, logger?: Console }} deps
 */
export function createApp({ model, memory = createMemoryStage("map"), logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "50kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/tutor", createTutorRouter(createTutorController({ model, memory, logger })));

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
