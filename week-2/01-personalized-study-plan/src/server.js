import dotenv from "dotenv";
import { loadConfig } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createChatModel } from "./config/model.js";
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
  const dbName = await connectDB(config.mongoUri);
  const app = createApp({ model: createChatModel(config) });
  app.listen(config.port, () => {
    console.log(`[study-plan] listening on http://localhost:${config.port} (model: ${config.model}, db: ${dbName}, key: set)`);
  });
} catch (err) {
  console.error(`[study-plan] startup failed: ${err.name}: ${String(err.message).split("\n")[0]}`);
  process.exit(1);
}
