import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { connectDb } from "./db.js";
import { firstLine } from "./errors.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// One reusable chat model for the life of the process. No temperature: Gemini 3 is tuned for its default.
const model = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });
const app = createApp({ model });

// The server starts even when MongoDB is down: requests then get a controlled 500, and recover when it is back.
connectDb(config.mongoUri)
  .then(() => console.log("[interview-prep] MongoDB connected"))
  .catch((err) => console.error(`[interview-prep] MongoDB connection failed: ${firstLine(err)}`));

app.listen(config.port, () => {
  console.log(`[interview-prep] listening on http://localhost:${config.port} (model: ${config.model}, key: set)`);
});
