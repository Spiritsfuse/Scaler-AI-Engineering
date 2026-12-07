import dotenv from "dotenv";
import { loadConfig } from "./config.js";
import { createGeminiClient } from "./geminiClient.js";
import { SYSTEM_INSTRUCTION, buildUserPrompt } from "./prompt.js";
import { createApp } from "./app.js";

dotenv.config({ quiet: true });

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// One client for the life of the process.
const gemini = createGeminiClient({ apiKey: config.apiKey, model: config.model });

const app = createApp({
  generateReply: (input) =>
    gemini.generateText({ systemInstruction: SYSTEM_INSTRUCTION, prompt: buildUserPrompt(input) }),
});

app.listen(config.port, () => {
  console.log(`[support] listening on http://localhost:${config.port} (model: ${config.model}, key: set)`);
});
