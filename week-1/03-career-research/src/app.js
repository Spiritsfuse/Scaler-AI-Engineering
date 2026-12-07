import express from "express";
import { analyzeSchema, toValidationError } from "./validation.js";
import { applyGuards, missingRoadmapWeeks, SEARCH_UNAVAILABLE_MESSAGE } from "./agent/guards.js";
import { DEFAULT_WEEKS } from "./validation.js";

/**
 * Builds the Express app around an injected agent (`ask(profile) -> {text, toolCalls, evidence}`),
 * so tests can run with a fake model and fake search tool.
 */
export function createApp({ agent, logger = console }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "20kb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/career/analyze", async (req, res) => {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.info("[career] 400 rejected before model call");
      return res.status(400).json(toValidationError(parsed.error));
    }

    try {
      const weeks = parsed.data.weeksAvailable ?? DEFAULT_WEEKS;
      let { text, evidence } = await agent.ask(parsed.data);

      // Rule 4: every roadmap week must be present. Retry the agent once, then give up with 502.
      const needsRoadmap = (t, ev) => Boolean(t) && ev?.successfulSearches > 0;
      let missing = needsRoadmap(text, evidence) ? missingRoadmapWeeks(text, weeks) : [];
      if (missing.length > 0) {
        logger.error(`[career] roadmap incomplete (missing week ${missing.join(", ")}); retrying once`);
        ({ text, evidence } = await agent.ask(parsed.data));
        missing = needsRoadmap(text, evidence) ? missingRoadmapWeeks(text, weeks) : [];
        if (missing.length > 0) {
          logger.error(`[career] 502 roadmap still incomplete (missing week ${missing.join(", ")})`);
          return res.status(502).json({ error: "The AI service returned an incomplete roadmap. Please try again." });
        }
      }

      if (!text) {
        logger.error("[career] 502 agent returned no final text");
        return res.status(502).json({ error: "The AI service returned an empty answer. Please try again." });
      }

      const guarded = applyGuards(text, evidence);
      if (!guarded.ok) {
        logger.error(`[career] 502 no roadmap: ${guarded.reason}; model text discarded`);
        return res.status(502).json({ error: SEARCH_UNAVAILABLE_MESSAGE });
      }
      logger.info(
        `[career] 200 searches ok=${evidence.successfulSearches}/${evidence.searchCalls}, retrieved urls=${evidence.urls.size}, links removed=${guarded.removed}${guarded.appended ? ", sources appended" : ""}`
      );
      logger.info(`[career] 200 response: ${JSON.stringify(guarded.text)}`);
      return res.status(200).json({ response: guarded.text });
    } catch (err) {
      logger.error(`[career] 502 upstream failure: ${String(err?.message ?? err).split("\n")[0]}`);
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
    logger.error(`[career] 500 unexpected error: ${err?.message ?? err}`);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
