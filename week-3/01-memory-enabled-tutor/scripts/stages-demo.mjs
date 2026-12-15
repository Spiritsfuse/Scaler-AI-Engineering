/**
 * Runs the REAL server in each memory stage (stateless, array, map) and prints the exact messages
 * array sent to the model for every request (role + first 80 chars, from the server's DEBUG_TRACE).
 * Synthetic data only. Output is printed and written to evidence/logs/stages-trace.log.
 *
 * Usage: node scripts/stages-demo.mjs        (needs GEMINI_API_KEY in .env; makes real Gemini calls)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chat, sleep, startServer } from "./lib/serverProcess.mjs";

const logFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "logs", "stages-trace.log");
const out = [];
const print = (line = "") => {
  console.log(line);
  out.push(line);
};
const excerpt = (body) => (typeof body?.response === "string" ? body.response.replace(/\s+/g, " ").slice(0, 220) : JSON.stringify(body));

const STAGES = [
  {
    mode: "stateless",
    port: 4201,
    title: "STAGE 1 - stateless (system + current prompt only)",
    turns: [
      ["demo-a", "Explain closures in JavaScript with one tiny example."],
      ["demo-a", "Explain the previous example again, but simpler."],
    ],
  },
  { mode: "array", port: 4211, title: "STAGE 2 - ONE shared array (unsafe: cross-conversation leak)", turns: leakTurns() },
  { mode: "map", port: 4212, title: "STAGE 3 - Map keyed by conversation id (isolated)", turns: leakTurns() },
];

function leakTurns() {
  return [
    ["chat-a", "My preferred language is JavaScript. Just acknowledge in one short sentence."],
    ["chat-b", "My preferred language is Python. Just acknowledge in one short sentence."],
    ["chat-a", "Which language did I say is my preferred one? Answer in one short sentence."],
  ];
}

async function runStage(stage) {
  print(`\n${"=".repeat(100)}\n${stage.title}   [MEMORY_MODE=${stage.mode}, port ${stage.port}]\n${"=".repeat(100)}`);
  const server = await startServer({ port: stage.port, env: { MEMORY_MODE: stage.mode, DEBUG_TRACE: "true" }, label: stage.mode });
  try {
    await server.takeNewLines(); // drop the startup line
    for (const [i, [id, prompt]] of stage.turns.entries()) {
      print(`\n--- request ${i + 1}: conversationId=${id}  prompt=${JSON.stringify(prompt)}`);
      const res = await chat(server.base, id, prompt);
      for (const line of await server.takeNewLines()) print(`    ${line}`);
      print(`    -> HTTP ${res.status}: ${excerpt(res.body)}`);
      await sleep(1500);
    }
  } finally {
    await server.stop();
  }
}

print(`Stage trace captured ${new Date().toISOString()} - real Gemini calls, synthetic data, DEBUG_TRACE=true (role + first 80 chars).`);
for (const stage of STAGES) await runStage(stage);
fs.mkdirSync(path.dirname(logFile), { recursive: true });
fs.appendFileSync(logFile, out.join("\n") + "\n");
console.log(`\nappended to ${path.relative(process.cwd(), logFile)}`);
