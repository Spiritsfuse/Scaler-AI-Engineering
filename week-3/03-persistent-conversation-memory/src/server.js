import dotenv from "dotenv";
import { ChatGoogle } from "@langchain/google";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { connectDatabase, ensureIndexes } from "./db.js";
import { Conversation } from "./models/Conversation.js";
import { Message } from "./models/Message.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

try {
  await connectDatabase(config.mongoUri);
  await ensureIndexes([Conversation, Message]);
} catch (err) {
  console.error(`[tutor] cannot connect to MongoDB: ${String(err.message).split("\n")[0]}`);
  process.exit(1);
}

// One reusable chat model for the life of the process. No temperature: Gemini 3 is tuned for its default.
const model = new ChatGoogle({ model: config.model, apiKey: config.apiKey, maxRetries: 2 });
const app = createApp({ model });

app.listen(config.port, () => {
  console.log(`[tutor] listening on http://localhost:${config.port} (model: ${config.model}, key: set, mongodb: connected)`);
});
