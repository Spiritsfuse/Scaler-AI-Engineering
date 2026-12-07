/**
 * Reads configuration from environment variables.
 * Keys are checked for presence only; they are never printed.
 */
export function loadConfig(env = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  const tavilyApiKey = env.TAVILY_API_KEY?.trim();

  const missing = [];
  if (!apiKey) missing.push("GEMINI_API_KEY");
  if (!model) missing.push("GEMINI_MODEL");
  if (!tavilyApiKey) missing.push("TAVILY_API_KEY");
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. Copy .env.example to .env and fill them in.`
    );
  }

  return {
    apiKey,
    model,
    tavilyApiKey,
    simulateSearchFailure: env.SIMULATE_SEARCH_FAILURE?.trim().toLowerCase() === "true",
    port: Number.parseInt(env.PORT, 10) || 4006,
  };
}
