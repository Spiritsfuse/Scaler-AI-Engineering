/**
 * Reads configuration from environment variables.
 * The API key is checked for presence only; it is never printed.
 */
export function loadConfig(env = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();

  const missing = [];
  if (!apiKey) missing.push("GEMINI_API_KEY");
  if (!model) missing.push("GEMINI_MODEL");
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`
    );
  }

  return {
    apiKey,
    model,
    port: Number.parseInt(env.PORT, 10) || 4001,
  };
}
