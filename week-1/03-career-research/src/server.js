import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { createCareerAgent } from "./agent/careerAgent.js";
import { createApp } from "./app.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// One model client for the life of the process. No temperature: Gemini 3 defaults.
const model = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });

let searchTool;
if (config.simulateSearchFailure) {
  console.warn("[career] WARNING: SIMULATE_SEARCH_FAILURE=true - web search is replaced by a stand-in that always fails.");
  // Same shape real Tavily returns on failure: an { error } object as data, not a thrown error.
  searchTool = tool(
    async () => JSON.stringify({ error: "Simulated search failure (SIMULATE_SEARCH_FAILURE=true)" }),
    {
      name: "tavily_search",
      description: "Search the web for current information.",
      schema: z.object({ query: z.string() }),
    }
  );
} else {
  searchTool = new TavilySearch({
    maxResults: 5,
    topic: "general",
    searchDepth: "basic",
    tavilyApiKey: config.tavilyApiKey,
  });
}

const agent = createCareerAgent({ model, tools: [searchTool] });

createApp({ agent }).listen(config.port, () => {
  console.log(`[career] listening on http://localhost:${config.port} (model: ${config.model}, keys: set)`);
});
