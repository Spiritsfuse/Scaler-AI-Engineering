/** One log line per request: method, path, status and duration. Bodies are never logged. */
export function createRequestLogger(logger) {
  return (req, res, next) => {
    const started = Date.now();
    res.on("finish", () => {
      logger.info(`[http] ${req.method} ${req.originalUrl.split("?")[0]} -> ${res.statusCode} (${Date.now() - started} ms)`);
    });
    next();
  };
}
