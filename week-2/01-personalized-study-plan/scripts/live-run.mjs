/**
 * Runs the real scenarios against the RUNNING server (real Gemini, real MongoDB) and writes evidence/live-run.json.
 * Env: BASE (default http://localhost:4101), FAIL_BASE (second instance with an invalid key, default http://localhost:4191),
 *      SERVER_LOG (path of the main server's redirected stdout, used to count model invocations per scenario).
 * Prerequisite: node scripts/seed.mjs (the synthetic React goal).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { snapshot } from "./db-evidence.mjs";

dotenv.config({ quiet: true });
const BASE = process.env.BASE ?? "http://localhost:4101";
const FAIL_BASE = process.env.FAIL_BASE ?? "http://localhost:4191";
const SERVER_LOG = process.env.SERVER_LOG;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "live-run.json");
const DAY_MS = 86_400_000;
const UNKNOWN_ID = "64b000000000000000000000";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const todayUtc = () => Math.floor(Date.now() / DAY_MS) * DAY_MS;
const dayLabel = (offset) => new Date(todayUtc() + offset * DAY_MS).toISOString().slice(0, 10);
const items = [];

async function http(base, method, url, body) {
  const started = Date.now();
  const res = await fetch(`${base}${url}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, ms: Date.now() - started, body: text ? JSON.parse(text) : "", headers: res.headers };
}
const call = (method, url, body) => http(BASE, method, url, body);

const modelCalls = () => (SERVER_LOG && fs.existsSync(SERVER_LOG) ? (fs.readFileSync(SERVER_LOG, "utf8").match(/\[planner\] invoking model/g) ?? []).length : null);
const planCount = async () => (await call("GET", "/api/plans")).body.length;

/** Runs one scenario, records it, prints a one-line summary. */
async function scenario({ name, expect, base = BASE, method, url, body, shown, note, retry = false }) {
  const callsBefore = modelCalls();
  let res = await http(base, method, url, body);
  let retried = "";
  for (let attempt = 1; retry && res.status === 502 && attempt <= 2; attempt += 1) {
    await sleep(20_000); // the free tier throttles per minute; wait before retrying
    res = await http(base, method, url, body);
    retried = ` The provider answered 502 first (free-tier throttling); retried ${attempt} time(s) after waiting 20 s each.`;
  }
  const callsAfter = modelCalls();
  const modelNote = callsBefore === null || base !== BASE ? "" : ` Model invocations during this request (server log): ${callsAfter - callsBefore}.`;
  const replay = res.headers.get("idempotent-replay") ? " Header Idempotent-Replay: true." : "";
  const n = items.length + 1;
  items.push({
    n,
    name,
    expect,
    request: { method, url: `${base}${url}`, ...(body === undefined ? {} : { body: shown ?? body }) },
    response: { status: res.status, ms: res.ms, body: res.body },
    note: `${note ?? ""}${modelNote}${replay}${retried}`.trim(),
  });
  console.log(`#${n} ${name}: HTTP ${res.status} in ${res.ms} ms${modelNote}${replay}${retried}`);
  await sleep(1500);
  return res;
}

async function createGoal(subject, offsetDays, extra = {}) {
  const { body } = await call("POST", "/api/goals", { subject, topics: ["Hooks", "Routing", "Redux"], deadline: dayLabel(offsetDays), hoursPerDay: 1.5, proficiency: "Beginner", ...extra });
  return body;
}

async function main() {
  const seed = (await call("GET", "/api/goals")).body.find((g) => g.subject === "React (synthetic seed)");
  if (!seed) throw new Error("Seed goal missing: run `node scripts/seed.mjs` first");
  const today = createGoal("Synthetic goal due today", 0);
  const past = createGoal("Synthetic goal past deadline", -3);
  const far = createGoal("Synthetic goal 45 days away", 45);
  const staleGoal = createGoal("Synthetic goal edited after preview", 4);
  const [goalToday, goalPast, goalFar, goalStale] = await Promise.all([today, past, far, staleGoal]);
  console.log(`Seed goal ${seed._id} deadline ${seed.deadline.slice(0, 10)}; today (UTC) ${dayLabel(0)}`);
  await snapshot("S0 before any request: only synthetic goals, no plans");

  const preview = (goal) => ({ method: "POST", url: "/api/plans/preview", body: { goalId: goal._id } });

  const p1 = await scenario({ name: "Preview: goal 4 days ahead, 1.5 h/day", expect: "200, days 5, availableHours 7.5, goalVersion, generatedPlan; nothing saved", ...preview(seed), retry: true });
  await scenario({ name: "Preview: deadline today", expect: "200, one-day plan (days 1, 1.5 h)", ...preview(goalToday), retry: true });
  await scenario({ name: "Preview: past deadline", expect: "400, model not invoked", ...preview(goalPast) });
  await scenario({ name: "Preview: deadline more than 30 days away", expect: "400, model not invoked", ...preview(goalFar) });

  const before = await planCount();
  await snapshot("S5 before preview + regenerate of the seed goal");
  await scenario({ name: "Preview again (regenerate)", expect: "200, new text, StudyPlan count unchanged", ...preview(seed), retry: true, note: `StudyPlan count before: ${before}.` });
  await scenario({ name: "Preview a third time (regenerate)", expect: "200, StudyPlan count still unchanged", ...preview(seed), retry: true, note: `StudyPlan count before: ${before}.` });
  const after = await planCount();
  items.at(-1).note += ` StudyPlan count after both regenerations: ${after}.`;
  console.log(`StudyPlan count before ${before} / after ${after}`);
  await snapshot("S5 after preview + 2 regenerations (counts must be unchanged)");

  const confirmBody = { goalId: p1.body.goalId, goalVersion: p1.body.goalVersion, generatedPlan: p1.body.generatedPlan };
  const confirmed = await scenario({ name: "Confirm the first preview", expect: "201, source ai, matching goalId, generatedPlan saved, no model call", method: "POST", url: "/api/plans/confirm", body: confirmBody });
  await snapshot("S6 after confirm: exactly one ai plan for the seed goal");

  await scenario({ name: "Duplicate confirm of the same approved draft (bonus)", expect: "200 replay of the same plan; still one plan", method: "POST", url: "/api/plans/confirm", body: confirmBody, note: `First confirm saved _id ${confirmed.body._id}.` });
  await snapshot("S11 after duplicate confirm: still one plan");

  const staleDraft = await scenario({ name: "Preview before editing the goal", expect: "200 (version recorded)", ...preview(goalStale), retry: true });
  const edit = await call("PATCH", `/api/goals/${goalStale._id}`, { hoursPerDay: 2 });
  items.at(-1).note = `Next, the goal was edited (PATCH hoursPerDay 1.5 -> 2): HTTP ${edit.status}, new updatedAt ${edit.body.updatedAt}.`;
  await scenario({ name: "Confirm after the goal was edited", expect: "409, request a new preview, nothing saved", method: "POST", url: "/api/plans/confirm", body: { goalId: staleDraft.body.goalId, goalVersion: staleDraft.body.goalVersion, generatedPlan: staleDraft.body.generatedPlan } });
  await snapshot("S7 after the 409: still only the one plan from S6");

  await scenario({ name: "Invalid goalId", expect: "400", method: "POST", url: "/api/plans/preview", body: { goalId: "not-an-id" } });
  await scenario({ name: "Unknown (well-formed) goalId", expect: "404", method: "POST", url: "/api/plans/preview", body: { goalId: UNKNOWN_ID } });
  await scenario({ name: "Confirm with blank generatedPlan", expect: "400", method: "POST", url: "/api/plans/confirm", body: { ...confirmBody, generatedPlan: "   " } });
  const huge = "x".repeat(50_001);
  await scenario({ name: "Confirm with generatedPlan over 50,000 characters", expect: "400", method: "POST", url: "/api/plans/confirm", body: { ...confirmBody, generatedPlan: huge }, shown: { ...confirmBody, generatedPlan: "<50001 x characters, abbreviated here>" } });
  await scenario({ name: "Retired coupled route /api/plans/generate", expect: "410, no model call, nothing saved", method: "POST", url: "/api/plans/generate", body: { goalId: seed._id } });

  await snapshot("S9 before provider failure");
  await scenario({ name: "Provider failure (second instance, invalid API key)", expect: "502 generic message, no plan saved", base: FAIL_BASE, ...preview(seed), note: "Server on port 4102 started with GEMINI_API_KEY=invalid-key-for-failure-demo; Gemini really rejects the call." });
  const failCount = await planCount();
  items.at(-1).note += ` StudyPlan count afterwards: ${failCount}.`;
  await snapshot("S9 after provider failure: counts unchanged");

  fs.writeFileSync(OUT, JSON.stringify({ title: "Week 2 / 01 Personalized AI Study Plan: live run", capturedAt: new Date().toISOString(), items }, null, 2));
  console.log(`Wrote ${items.length} items to ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
