/**
 * Database-failure scenarios, run while the main server (port 4101) stays up.
 *   node scripts/live-extra.mjs db-down       after the private mongod was stopped: expects the controlled 500
 *   node scripts/live-extra.mjs db-recovered  after mongod was restarted: expects normal service again
 * Appends one item to evidence/live-run.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:4101";
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "live-run.json");
const mode = process.argv[2];
const capture = JSON.parse(fs.readFileSync(FILE, "utf8"));
const seedGoalId = capture.items[0].request.body.goalId;

const SCENARIOS = {
  "db-down": {
    name: "Database unavailable (private mongod stopped)",
    expect: "500 generic body, no stack trace, no model call",
    method: "POST",
    url: "/api/plans/preview",
    body: { goalId: seedGoalId },
    note: "The private mongod on port 27111 was stopped while the API stayed up; the driver waited for server selection (3 s limit) and the API returned a controlled 500.",
  },
  "db-recovered": {
    name: "Database back (mongod restarted)",
    expect: "200, saved plan still there, API recovered without restart",
    method: "GET",
    url: "/api/plans",
    note: "mongod was started again on the same data directory; the API process was NOT restarted.",
  },
};

const s = SCENARIOS[mode];
if (!s) throw new Error(`Usage: node scripts/live-extra.mjs ${Object.keys(SCENARIOS).join("|")}`);
const started = Date.now();
const res = await fetch(`${BASE}${s.url}`, { method: s.method, headers: { "content-type": "application/json" }, body: s.body ? JSON.stringify(s.body) : undefined });
const body = await res.json();
const ms = Date.now() - started;
const shown = mode === "db-recovered" ? { _note: `${body.length} plan(s) returned`, plans: body.map((p) => ({ _id: p._id, goalId: p.goalId, title: p.title, source: p.source })) } : body;
const item = {
  n: capture.items.length + 1,
  name: s.name,
  expect: s.expect,
  request: { method: s.method, url: `${BASE}${s.url}`, ...(s.body ? { body: s.body } : {}) },
  response: { status: res.status, ms, body: shown },
  note: s.note,
};
capture.items.push(item);
fs.writeFileSync(FILE, JSON.stringify(capture, null, 2));
console.log(`#${item.n} ${item.name}: HTTP ${res.status} in ${ms} ms`);
