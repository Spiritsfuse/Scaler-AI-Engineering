import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { createMemoryStage } from "./services/memoryStage.js";
import { withTrace } from "./debugTrace.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// One reusable chat model for the life of the process. No temperature: Gemini 3 is tuned for its default.
const chatModel = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });
const model = config.debugTrace ? withTrace(chatModel) : chatModel;

const app = createApp({ model, memory: createMemoryStage(config.memoryMode) });

app.listen(config.port, () => {
  console.log(
    `[tutor] listening on http://localhost:${config.port} (model: ${config.model}, memory: ${config.memoryMode}, trace: ${config.debugTrace}, key: set)`
  );
});
