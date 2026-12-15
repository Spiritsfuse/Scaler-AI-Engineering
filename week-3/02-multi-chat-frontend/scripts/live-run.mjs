/**
 * API-level live scenarios against the REAL running API (real Gemini). Writes evidence/live-run.json.
 * Needs: good API on 4202 and, for the 502 scenario, an instance started with an invalid key on 4212:
 *   GEMINI_API_KEY=invalid-key-for-failure-demo PORT=4212 node src/server.js
 * Usage: node scripts/live-run.mjs     then: node ../../tools/evidence/render.mjs .
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = process.env.API_URL || "http://localhost:4202";
const BAD_API = process.env.BAD_API_URL || "http://localhost:4212";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const idA = randomUUID();
const idB = randomUUID();
const items = [];

async function call(method, url, body) {
  const started = Date.now();
  const res = await fetch(url, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, ms: Date.now() - started, body: text ? JSON.parse(text) : "" };
}

/** Records one scenario. A 502 where a 200 was expected is retried (free-tier quota) and the retry is noted. */
async function scenario({ name, expect, method, url, body, retryOn502 = false }) {
  await sleep(1500);
  let response = await call(method, url, body);
  let note = "";
  for (let retry = 1; retryOn502 && response.status === 502 && retry <= 3; retry += 1) {
    note += `Retry ${retry}: first attempt returned 502 (provider rate limit); waited 25 s. `;
    await sleep(25_000);
    response = await call(method, url, body);
  }
  const item = { n: items.length + 1, name, expect, request: { method, url, ...(body === undefined ? {} : { body }) }, response };
  if (note) item.note = note.trim();
  items.push(item);
  const answer = typeof response.body === "object" ? response.body.response ?? response.body.error ?? "" : "";
  console.log(`${item.n}. ${name}: ${response.status} (${response.ms} ms) ${String(answer).replace(/\s+/g, " ").slice(0, 110)}`);
  return item;
}

const chat = (conversationId, prompt) => ({ method: "POST", url: `${API}/api/tutor/chat`, body: { conversationId, prompt } });

await scenario({ name: "Chat A, message 1 (store a fact)", expect: "200, conversationId echoed", retryOn502: true, ...chat(idA, "For this test remember my secret word: PELICAN-42. Reply with just OK.") });
await scenario({ name: "Chat A, message 2 (same ID, recalls it)", expect: "200, answer uses the stored history", retryOn502: true, ...chat(idA, "What was my secret word? Answer with the word only.") });
await scenario({ name: "Chat B, refers only to A (isolation)", expect: "200, honest 'no record'; A's history not supplied", retryOn502: true, ...chat(idB, "What was my secret word? If you have no record of one in this conversation, say so.") });
await scenario({ name: "DELETE chat A (server forgets A)", expect: "204 no body", method: "DELETE", url: `${API}/api/tutor/conversations/${idA}` });
await scenario({ name: "Chat A after DELETE (fresh start)", expect: "200, no record of the secret word", retryOn502: true, ...chat(idA, "What was my secret word? If you have no record of one in this conversation, say so.") });
await scenario({ name: "Validation: empty prompt", expect: "400, model not called", ...chat(idA, "") });
await scenario({ name: "Validation: whitespace-only prompt", expect: "400", ...chat(idA, "   ") });
await scenario({ name: "Validation: bad conversationId (space)", expect: "400", ...chat("bad id", "hello") });
await scenario({ name: "Validation: conversationId 101 characters", expect: "400", ...chat("a".repeat(101), "hello") });
await scenario({ name: "Validation: DELETE with invalid id", expect: "400", method: "DELETE", url: `${API}/api/tutor/conversations/${"b".repeat(101)}` });
await scenario({ name: "Provider failure (invalid key instance on 4212)", expect: "502, safe message, nothing stored", method: "POST", url: `${BAD_API}/api/tutor/chat`, body: { conversationId: randomUUID(), prompt: "Hello, are you there?" } });

const capture = { title: "Week 3 / 02 Multi-chat UI - API scenarios (real Gemini)", capturedAt: new Date().toISOString(), items };
fs.writeFileSync(path.join(root, "evidence", "live-run.json"), JSON.stringify(capture, null, 2) + "\n");
console.log("wrote evidence/live-run.json");
