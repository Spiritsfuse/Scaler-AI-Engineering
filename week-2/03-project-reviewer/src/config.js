/**
 * Reads configuration from environment variables.
 * The API key is checked for presence only; it is never printed.
 */
export function loadConfig(env = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  const mongoUri = env.MONGO_URI?.trim();

  const missing = [];
  if (!apiKey) missing.push("GEMINI_API_KEY");
  if (!model) missing.push("GEMINI_MODEL");
  if (!mongoUri) missing.push("MONGO_URI");
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`
    );
  }

  return {
    apiKey,
    model,
    mongoUri,
    port: Number.parseInt(env.PORT, 10) || 4103,
    clientOrigin: env.CLIENT_ORIGIN?.trim() || "http://localhost:5203",
  };
}
