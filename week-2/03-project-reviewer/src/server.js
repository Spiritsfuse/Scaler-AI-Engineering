import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { connectDb } from "./db.js";
import { createApp } from "./app.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

try {
  const connection = await connectDb(config.mongoUri);
  console.log(`[reviewer] MongoDB connected (db: ${connection.name})`);
} catch (err) {
  console.error(`[reviewer] Database startup failed: ${err.name}`);
  process.exit(1);
}

// One reusable chat model for the life of the process. No temperature: Gemini 3 is tuned for its default.
const model = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });
const app = createApp({ model, modelName: config.model, clientOrigin: config.clientOrigin });

app.listen(config.port, () => {
  console.log(`[reviewer] listening on http://localhost:${config.port} (model: ${config.model}, key: set)`);
});
