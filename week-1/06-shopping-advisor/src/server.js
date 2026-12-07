import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { createSearchTool } from "./tavily.js";
import { createShoppingAgent } from "./agent/shoppingAgent.js";
import { createApp } from "./app.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// One model client and one agent for the life of the process. No temperature: Gemini 3 defaults.
const model = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });
const searchTool = createSearchTool({
  tavilyApiKey: config.tavilyApiKey,
  simulateFailure: config.simulateSearchFailure,
});
const agent = createShoppingAgent({ model, searchTool });

createApp({ agent }).listen(config.port, () => {
  console.log(
    `[shopping] listening on http://localhost:${config.port} (model: ${config.model}, gemini key: set, tavily key: set` +
      `${config.simulateSearchFailure ? ", SEARCH FAILURE SIMULATION ON" : ""})`
  );
});
