/**
 * Live scenarios against the REAL running server (real Gemini, real MongoDB), run in phases because the
 * brief needs a backend restart, a second server with a bad key and a stopped database in between.
 *   node scripts/live-run.mjs 1|2|3|4|5     (phase 1 starts a new evidence/live-run.json)
 * Each phase appends its items to evidence/live-run.json and its DB snapshots to evidence/logs/db-evidence.log.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { snapshot, readCounts } from "./db-evidence.mjs";

dotenv.config({ quiet: true });
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const captureFile = path.join(root, "evidence", "live-run.json");
const MAIN = "http://localhost:4203";
const BAD_KEY_SERVER = "http://localhost:4204";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const capture = fs.existsSync(captureFile) && process.argv[2] !== "1"
  ? JSON.parse(fs.readFileSync(captureFile, "utf8"))
  : { title: "Week 3 / 03 Persistent AI conversation history: live run", capturedAt: new Date().toISOString(), items: [] };

async function send(name, expect, method, base, route, body, note) {
  const started = Date.now();
  let status = 0;
  let parsed = "";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const res = await fetch(base + route, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    status = res.status;
    const text = await res.text();
    parsed = text === "" ? "" : JSON.parse(text);
    if (status !== 502 || base === BAD_KEY_SERVER || expect.includes("502")) break;
    console.log(`  (got 502 on attempt ${attempt}; retrying once after 5 s - provider hiccup)`);
    await pause(5000);
  }
  const item = {
    n: capture.items.length + 1,
    name,
    expect,
    request: { method, url: base + route, ...(body === undefined ? {} : { body }) },
    response: { status, ms: Date.now() - started, body: parsed },
    ...(note ? { note } : {}),
  };
  capture.items.push(item);
  fs.mkdirSync(path.dirname(captureFile), { recursive: true });
  fs.writeFileSync(captureFile, JSON.stringify(capture, null, 2));
  console.log(`#${item.n} ${name} -> ${status} (${item.response.ms} ms) ${JSON.stringify(parsed).slice(0, 230)}`);
  await pause(1500);
  return item;
}

const chat = (name, expect, id, prompt, base = MAIN, note) =>
  send(name, expect, "POST", base, "/api/tutor/chat", { conversationId: id, prompt }, note);

const phases = {
  async 1() {
    await snapshot("BEFORE phase 1 (empty database)");
    await chat("Fresh ID, first turn", "200; 1 conversation + 2 messages", "demo-chat-1", "My preferred language is JavaScript. Please remember it.");
    await snapshot("AFTER scenario 1: fresh id demo-chat-1, first turn (expect 1 conversation, 2 messages)");
    await chat("Second turn, same ID", "200; same conversation, 4 messages", "demo-chat-1", "Show me a tiny closure example in my preferred language.");
    await snapshot("AFTER scenario 2: second turn on demo-chat-1 (expect 1 conversation, 4 messages, title unchanged)");
  },
  async 2() {
    await snapshot("BEFORE phase 2 (backend was just restarted; database untouched)");
    await chat("After backend restart, same ID", "200; answer uses the stored history (JavaScript)", "demo-chat-1", "What is my preferred language?", MAIN, "Backend process was restarted before this call; its RAM was empty.");
    await chat("Different ID has no context", "200; model does not know the language", "demo-chat-2", "What is my preferred language?");
    await chat("Second conversation, own context", "200; recalls Python", "demo-chat-2", "My preferred language is Python. Remember it, and tell me which language I prefer.");
    await snapshot("AFTER scenarios 3-5: restart reuse, other id, second conversation");
    await send("List conversations", "200; titles, latest updated first (demo-chat-2 first)", "GET", MAIN, "/api/conversations");
    await send("Read messages of an existing conversation", "200; ordered role/content", "GET", MAIN, "/api/conversations/demo-chat-1/messages");
    await send("Unknown conversation", "404", "GET", MAIN, "/api/conversations/does-not-exist/messages");
    await send("Invalid ID on GET", "400", "GET", MAIN, "/api/conversations/bad.id!/messages");
    const before = await readCounts();
    await send("Invalid ID on POST", "400; nothing written", "POST", MAIN, "/api/tutor/chat", { conversationId: "bad id!", prompt: "hello" });
    await send("Empty prompt", "400; nothing written", "POST", MAIN, "/api/tutor/chat", { conversationId: "demo-chat-1", prompt: "   " });
    const after = await readCounts();
    console.log("counts around the two 400s:", before, after);
    await snapshot(`AFTER the 400 scenarios (counts before: ${JSON.stringify(before)}, after: ${JSON.stringify(after)})`);
  },
  async 3() {
    const before = await snapshot("BEFORE provider failure (server on 4204 has an invalid API key)");
    const item = await chat("Provider failure (invalid key)", "502; nothing written", "demo-chat-1", "This turn must not be stored.", BAD_KEY_SERVER, "Second server instance with GEMINI_API_KEY=invalid-key-for-failure-demo; real Gemini rejection.");
    const after = await snapshot("AFTER provider failure (counts must equal the BEFORE snapshot)");
    item.note += ` DB counts before ${JSON.stringify(before)} / after ${JSON.stringify(after)}.`;
    fs.writeFileSync(captureFile, JSON.stringify(capture, null, 2));
  },
  async 4() {
    await send("Database unavailable: chat", "500, no false success", "POST", MAIN, "/api/tutor/chat", { conversationId: "demo-chat-1", prompt: "Is the database up?" }, "mongod (port 27116) was stopped while the server stayed up.");
    await send("Database unavailable: list", "500", "GET", MAIN, "/api/conversations");
    await send("Database unavailable: health still ok", "200 (process alive)", "GET", MAIN, "/health");
  },
  async 5() {
    await send("Recovery after mongod restart: read", "200; data survived", "GET", MAIN, "/api/conversations/demo-chat-1/messages", undefined, "mongod restarted on the same data directory; the server was NOT restarted.");
    await chat("Recovery after mongod restart: chat", "200; history still used", "demo-chat-1", "Remind me which language I prefer, in five words.");
    await snapshot("AFTER recovery (server kept running, mongod restarted)");
  },
};

const phase = process.argv[2];
if (!phases[phase]) {
  console.error("usage: node scripts/live-run.mjs 1|2|3|4|5");
  process.exit(1);
}
const needsDb = phase !== "4";
if (needsDb) await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
await phases[phase]();
if (needsDb) await mongoose.disconnect();
