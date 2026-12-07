import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { createExpenseAgent } from "./agent/expenseAgent.js";
import { createApp } from "./app.js";
import { createExpenseStore } from "./expenseStore.js";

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
const agent = createExpenseAgent({ model, store: createExpenseStore() });

createApp({ agent }).listen(config.port, () => {
  console.log(`[expenses] listening on http://localhost:${config.port} (model: ${config.model}, key: set)`);
});
