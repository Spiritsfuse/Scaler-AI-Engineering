/**
 * Live scenarios against the REAL server (map mode, real Gemini). The script starts and stops the server
 * itself (including a restart and a second instance with an invalid key for the 502 case).
 * Writes evidence/live-run.json and appends to evidence/logs/live-run.log. Synthetic data only.
 *
 * Usage: node scripts/live-run.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { call, chat, sleep, startServer } from "./lib/serverProcess.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logFile = path.join(root, "evidence", "logs", "live-run.log");
const MAIN_PORT = 4201;
const FAIL_PORT = 4213;
const ENV = { MEMORY_MODE: "map", DEBUG_TRACE: "true" };

const items = [];
const logLines = [`\n===== live run ${new Date().toISOString()} (map mode, DEBUG_TRACE=true, real Gemini) =====`];
const log = (line) => {
  console.log(line);
  logLines.push(line);
};

/** Runs one scenario step: performs the request, captures the server trace and records the item. */
async function step(server, name, expect, request, send, { sleepMs = 1500, retryQuota = true } = {}) {
  let res = await send();
  let retried = false;
  // Free-tier quota (429) shows up as a genuine 502. Wait and retry ONCE, and say so in the evidence.
  if (res.status === 502 && retryQuota) {
    log(`      (502 on "${name}"; waiting 45 s and retrying once, likely free-tier quota)`);
    (await server.takeNewLines()).forEach((l) => log(`      server> [first attempt] ${l}`));
    await sleep(45_000);
    retried = true;
    res = await send();
  }
  const serverLines = await server.takeNewLines();
  const trace = serverLines.filter((l) => l.startsWith("[trace]")).join("\n");
  const answer = typeof res.body?.response === "string" ? ` answer=${JSON.stringify(res.body.response.replace(/\s+/g, " ").slice(0, 160))}` : "";
  log(`#${items.length + 1} ${name}: HTTP ${res.status} (${res.ms} ms)${answer}`);
  serverLines.forEach((l) => log(`      server> ${l}`));
  items.push({
    n: items.length + 1,
    name,
    expect,
    request: { ...request, url: `${server.base}${request.path}` },
    response: { status: res.status, ms: res.ms, body: res.body },
    note: (retried ? "First attempt returned 502 (provider quota); this is the retry after 45 s. " : "") + (trace ? `Model input seen by the server (role + first 80 chars): ${trace.replace(/\[trace\] ?/g, "").replace(/\n/g, " | ")}` : ""),
  });
  delete items.at(-1).request.path;
  await sleep(sleepMs);
  return res;
}

const post = (id, prompt) => ({ method: "POST", path: "/api/tutor/chat", body: { conversationId: id, prompt } });
const sendChat = (server, id, prompt) => () => chat(server.base, id, prompt);

async function mainScenarios(server) {
  await server.takeNewLines();
  const A = "live-chat-a";
  const B = "live-chat-b";
  await step(server, "Chat A: state preference JavaScript", "200, acknowledged", post(A, "My preferred language is JavaScript. Just acknowledge in one short sentence."), sendChat(server, A, "My preferred language is JavaScript. Just acknowledge in one short sentence."));
  await step(server, "Chat A: which language?", "Recalls JavaScript", post(A, "Which language did I say is my preferred one? Answer in one short sentence."), sendChat(server, A, "Which language did I say is my preferred one? Answer in one short sentence."));
  await step(server, "Chat B: state preference Python", "200, acknowledged", post(B, "My preferred language is Python. Just acknowledge in one short sentence."), sendChat(server, B, "My preferred language is Python. Just acknowledge in one short sentence."));
  await step(server, "Chat B: which language?", "Recalls Python, not A's JavaScript", post(B, "Which language did I say is my preferred one? Answer in one short sentence."), sendChat(server, B, "Which language did I say is my preferred one? Answer in one short sentence."));

  const explain = "Explain closures in JavaScript with one tiny example.";
  const simplify = "Simplify the previous example.";
  await step(server, "Chat C: explain closures", "200, explanation with example", post("live-chat-c", explain), sendChat(server, "live-chat-c", explain));
  await step(server, "Chat C: simplify the previous example", "Uses the previous assistant message", post("live-chat-c", simplify), sendChat(server, "live-chat-c", simplify));

  const del = { method: "DELETE", path: `/api/tutor/conversations/${A}` };
  await step(server, "Clear chat A", "204, empty body", del, () => call(server.base, "DELETE", del.path));
  const which = "Which language did I say is my preferred one? Answer in one short sentence.";
  await step(server, "Chat A after clear: which language?", "Empty previous history; model does not know", post(A, which), sendChat(server, A, which));
  await step(server, "Chat B after clearing A: which language?", "B history unaffected (still Python)", post(B, which), sendChat(server, B, which));
}

async function validationScenarios(server) {
  const bad = (name, body) =>
    step(server, name, "400, model not called", { method: "POST", path: "/api/tutor/chat", body }, () => call(server.base, "POST", "/api/tutor/chat", body), { sleepMs: 200, retryQuota: false });
  await bad("Validation: missing conversationId", { prompt: "hello" });
  await bad("Validation: empty prompt", { conversationId: "live-chat-a", prompt: "   " });
  await bad("Validation: bad id characters", { conversationId: "chat/../1 !", prompt: "hello" });
}

async function restartScenario(server) {
  log("--- restarting the backend (stop + start): all Map histories should disappear");
  await server.stop();
  const restarted = await startServer({ port: MAIN_PORT, env: ENV, label: "main-restarted" });
  await restarted.takeNewLines();
  const which = "Which language did I say is my preferred one? Answer in one short sentence.";
  await step(restarted, "After backend restart: chat B asks which language", "History gone; model does not recall Python", post("live-chat-b", which), sendChat(restarted, "live-chat-b", which));
  return restarted;
}

async function failureScenario() {
  const failing = await startServer({ port: FAIL_PORT, env: { ...ENV, GEMINI_API_KEY: "invalid-key-for-failure-demo" }, label: "failing" });
  await failing.takeNewLines();
  try {
    const first = "My preferred language is Rust. Just acknowledge.";
    const second = "Which language did I say is my preferred one?";
    await step(failing, "Model failure (invalid key): turn 1", "502, generic error, no upstream text", post("fail-chat", first), sendChat(failing, "fail-chat", first), { sleepMs: 500, retryQuota: false });
    const res = await step(failing, "Model failure: turn 2 proves history unchanged", "502 again; trace shows only system + current prompt (turn 1 was not stored)", post("fail-chat", second), sendChat(failing, "fail-chat", second), { sleepMs: 200, retryQuota: false });
    return res;
  } finally {
    await failing.stop();
  }
}

let main = await startServer({ port: MAIN_PORT, env: ENV, label: "main" });
try {
  await mainScenarios(main);
  await validationScenarios(main);
  main = await restartScenario(main);
} finally {
  await main.stop();
}
await failureScenario();

fs.mkdirSync(path.dirname(logFile), { recursive: true });
fs.appendFileSync(logFile, logLines.join("\n") + "\n");
fs.writeFileSync(
  path.join(root, "evidence", "live-run.json"),
  JSON.stringify({ title: "Week 3 / 01 Memory-Enabled Coding Tutor - live run (map mode)", capturedAt: new Date().toISOString(), items }, null, 2) + "\n"
);
log(`wrote evidence/live-run.json with ${items.length} items`);
