export const MEMORY_MODES = Object.freeze(["stateless", "array", "map"]);

/**
 * Reads configuration from environment variables.
 * The API key is checked for presence only; it is never printed.
 */
export function loadConfig(env = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  const memoryMode = (env.MEMORY_MODE?.trim() || "map").toLowerCase();

  const missing = [];
  if (!apiKey) missing.push("GEMINI_API_KEY");
  if (!model) missing.push("GEMINI_MODEL");
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`
    );
  }
  if (!MEMORY_MODES.includes(memoryMode)) {
    throw new Error(`MEMORY_MODE must be one of: ${MEMORY_MODES.join(", ")}`);
  }

  return {
    apiKey,
    model,
    memoryMode,
    debugTrace: env.DEBUG_TRACE?.trim().toLowerCase() === "true",
    port: Number.parseInt(env.PORT, 10) || 4201,
  };
}
