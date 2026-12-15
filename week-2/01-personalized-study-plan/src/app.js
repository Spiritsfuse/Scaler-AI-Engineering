import express from "express";
import goalsRouter from "./routes/goals.js";
import { createPlansRouter } from "./routes/plans.js";
import { createAiRouter } from "./routes/ai.js";
import { createPlanningService } from "./services/planning.service.js";
import { createPlanningController } from "./controllers/planning.js";
import { createChatController } from "./controllers/ai.js";
import { createErrorHandler } from "./middleware/errors.js";
import { createRequestLogger } from "./middleware/requestLog.js";

/**
 * Builds the Express app. The chat model is injected (any object with `invoke(messages)`), so tests use a
 * fake and the real server passes one ChatGoogle instance. `now` is injected too, so calendar rules are testable.
 * The Mongoose connection is opened by the caller (server.js or the tests).
 *
 * @param {{ model: { invoke: (messages: unknown[]) => Promise<unknown> }, now?: () => Date, logger?: Console }} deps
 */
export function createApp({ model, now = () => new Date(), logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(createRequestLogger(logger));
  app.use(express.json({ limit: "200kb" })); // above the 50,000-character plan limit even for multi-byte text

  const planning = createPlanningController(createPlanningService({ model, now, logger }));
  const chat = createChatController({ model, logger });

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/goals", goalsRouter);
  app.use("/api/plans", createPlansRouter(planning));
  app.use("/api/ai", createAiRouter(chat));

  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
  app.use(createErrorHandler(logger));
  return app;
}
