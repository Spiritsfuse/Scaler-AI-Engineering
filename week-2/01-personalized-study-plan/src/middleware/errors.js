import { HttpError, firstLine } from "../lib/errors.js";

/** Consistent JSON errors: { error, details? }. Unexpected errors (including database ones) become a generic 500. */
export function createErrorHandler(logger) {
  // Express recognises error handlers by their four parameters.
  return (err, _req, res, _next) => {
    if (err instanceof HttpError) {
      logger.info(`[api] ${err.status} ${err.message}`);
      const body = err.details ? { error: err.message, details: err.details } : { error: err.message };
      return res.status(err.status).json(body);
    }
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON" });
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });
    if (err?.name === "ValidationError" || err?.name === "CastError") {
      return res.status(400).json({ error: "Invalid request" });
    }
    logger.error(`[api] 500 unexpected error (${err?.name ?? "Error"}): ${firstLine(err)}`);
    return res.status(500).json({ error: "Internal server error" });
  };
}
