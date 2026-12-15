/**
 * Live scenarios against the REAL running server (real Gemini, real MongoDB).
 *
 *   node scripts/live-run.mjs main      scenarios 1..n (server must be up on API_URL, log in SERVER_LOG)
 *   node scripts/live-run.mjs persist   after a server restart: reviews are still there
 *   node scripts/live-run.mjs dbdown    while the private mongod is stopped: controlled 500
 *   node scripts/live-run.mjs recover   after mongod is started again: service recovers
 *
 * Results accumulate in evidence/live-run.json (the `main` phase starts a fresh file).
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { ROOT, commit, loadCapture, record, saveCapture, sleep } from "./lib.mjs";
import { RUBRIC, COMPLETE, SUMMARY_ONLY, INJECTION } from "./data.mjs";

dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });
const SERVER_LOG = process.env.SERVER_LOG || path.join(ROOT, "evidence", "logs", "server-current.tmp.log");
const PAUSE_MS = 2000; // space out live model calls (free-tier limits)
const MISSING_ID = "64b7f0f0f0f0f0f0f0f0f0f0";

const phase = process.argv[2] || "main";
const capture = loadCapture(phase === "main");
const state = path.join(ROOT, "evidence", "state.tmp.log");

const modelCalls = () => (fs.existsSync(SERVER_LOG) ? (fs.readFileSync(SERVER_LOG, "utf8").match(/\[llm\] invoking model/g) ?? []).length : 0);
const noteModelCalls = (item, before, expectedDelta) => {
  const delta = modelCalls() - before;
  item.note = `${item.note ? `${item.note} ` : ""}Model invocations in the server log during this request: ${delta}${delta === expectedDelta ? "" : " (UNEXPECTED)"}.`;
  saveCapture(capture);
};

const RETRY_WAITS_MS = [20000, 40000, 60000]; // provider quota/overload: wait, then retry (reported in the item note)

/** Generates a draft; on a provider failure (502) waits and retries, keeping only the final attempt as the item. */
async function generateWithRetry(name, expect, submissionId) {
  const failures = [];
  for (let attempt = 0; ; attempt += 1) {
    const item = await record(capture, { name, expect, method: "POST", path: `/api/submissions/${submissionId}/reviews`, push: false });
    if (item.response.status !== 502 || attempt >= RETRY_WAITS_MS.length) {
      if (failures.length > 0) item.note = `Earlier attempt(s) failed with HTTP ${failures.join(", ")} (provider quota/overload, shown in the server log); this is attempt ${attempt + 1}.`;
      commit(capture, item);
      await sleep(PAUSE_MS);
      return item;
    }
    failures.push(item.response.status);
    console.log(`  provider error; waiting ${RETRY_WAITS_MS[attempt] / 1000} s before retry`);
    await sleep(RETRY_WAITS_MS[attempt]);
  }
}

async function createRubricAndSubmissions() {
  const rubric = await record(capture, { name: "Create rubric (mock)", expect: "201, rubric stored with 4 criteria", method: "POST", path: "/api/rubrics", body: RUBRIC });
  const rubricId = rubric.response.body._id;
  const mk = (name, data, expect) => record(capture, { name, expect, method: "POST", path: "/api/submissions", body: { rubricId, ...data } });
  const complete = await mk("Create submission: complete, with validation evidence", COMPLETE, "201, status pending");
  const summaryOnly = await mk("Create submission: summary only (no code)", SUMMARY_ONLY, "201, codeExcerpt empty, status pending");
  const injection = await mk("Create submission: code comment tries to override the rubric", INJECTION, "201, status pending");
  return { rubricId, complete: complete.response.body._id, summaryOnly: summaryOnly.response.body._id, injection: injection.response.body._id };
}

async function validationScenarios(ids) {
  let before = modelCalls();
  let item = await record(capture, { name: "Invalid submission id on generate", expect: "400, model not called", method: "POST", path: "/api/submissions/not-an-id/reviews" });
  noteModelCalls(item, before, 0);
  before = modelCalls();
  item = await record(capture, { name: "Missing submission on generate", expect: "404, model not called", method: "POST", path: `/api/submissions/${MISSING_ID}/reviews` });
  noteModelCalls(item, before, 0);
  await record(capture, { name: "Missing rubric on create submission", expect: "404", method: "POST", path: "/api/submissions", body: { rubricId: MISSING_ID, projectName: "x", summary: "y" } });
  await record(capture, { name: "Rubric without criteria", expect: "400, nothing stored", method: "POST", path: "/api/rubrics", body: { title: "No criteria", assignmentInstructions: "Do something." } });
  await record(capture, { name: "Rubric with empty criteria list", expect: "400", method: "POST", path: "/api/rubrics", body: { title: "Empty", criteria: [], assignmentInstructions: "Do something." } });
  await record(capture, { name: "Submission with invalid rubricId", expect: "400", method: "POST", path: "/api/submissions", body: { rubricId: "123", projectName: "x", summary: "y" } });
  await deletedRubricScenario(ids);
}

/** Setup uses the database directly (there is no delete endpoint): a submission whose rubric was removed. */
async function deletedRubricScenario(ids) {
  const rubric = await record(capture, { name: "Setup: throwaway rubric", expect: "201", method: "POST", path: "/api/rubrics", body: { ...RUBRIC, title: "Throwaway rubric" } });
  const sub = await record(capture, { name: "Setup: submission on the throwaway rubric", expect: "201", method: "POST", path: "/api/submissions", body: { rubricId: rubric.response.body._id, projectName: "Orphan", summary: "Orphaned submission." } });
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.collection("rubrics").deleteOne({ _id: new mongoose.Types.ObjectId(rubric.response.body._id) });
  await mongoose.disconnect();
  const before = modelCalls();
  const item = await record(capture, { name: "Rubric deleted behind the submission, generate", expect: "404 Rubric not found, model not called", method: "POST", path: `/api/submissions/${sub.response.body._id}/reviews`, note: "The rubric document was removed directly in MongoDB for this scenario (the API has no delete endpoint)." });
  noteModelCalls(item, before, 0);
}

async function approvalScenarios(draft) {
  const edited = `${draft.draftFeedback}\n\nInstructor note: please add automated tests next time.`;
  await record(capture, { name: "Approve with empty finalFeedback", expect: "400, review stays draft", method: "PATCH", path: `/api/reviews/${draft._id}/approve`, body: { finalFeedback: "   " } });
  await record(capture, { name: "Approve with oversized finalFeedback", expect: "400, review stays draft", method: "PATCH", path: `/api/reviews/${draft._id}/approve`, body: { finalFeedback: "x".repeat(5001) }, note: "Body was 5001 characters of 'x' (shown truncated)." });
  await record(capture, { name: "Approve with invalid review id", expect: "400", method: "PATCH", path: "/api/reviews/bad-id/approve", body: { finalFeedback: "ok" } });
  await record(capture, { name: "Approve a review that does not exist", expect: "404", method: "PATCH", path: `/api/reviews/${MISSING_ID}/approve`, body: { finalFeedback: "ok" } });
  const approved = await record(capture, { name: "Edit then approve", expect: "200, status approved, finalFeedback = edited text, draftFeedback unchanged", method: "PATCH", path: `/api/reviews/${draft._id}/approve`, body: { finalFeedback: edited } });
  await record(capture, { name: "Submission is now reviewed", expect: "200, status reviewed for the approved submission", method: "GET", path: "/api/submissions" });
  await record(capture, { name: "Approve the same review twice", expect: "409", method: "PATCH", path: `/api/reviews/${draft._id}/approve`, body: { finalFeedback: "Second approval attempt" } });
  return approved;
}

async function bonusScenarios(ids) {
  const second = await generateWithRetry("Bonus: second draft for the already approved submission", "201, a new draft; approved review untouched", ids.complete);
  await record(capture, { name: "Bonus: list shows approved review and the new draft side by side", expect: "200, 1 approved + 1 draft (2 drafts total incl. the approved one's original)", method: "GET", path: `/api/submissions/${ids.complete}/reviews` });
  if (second.response.status === 201) {
    await record(capture, { name: "Bonus rule: approve the second draft", expect: "409, one approved review per submission", method: "PATCH", path: `/api/reviews/${second.response.body._id}/approve`, body: { finalFeedback: "Trying to approve a second review" } });
  }
}

/** Second server instance with an invalid key: Gemini genuinely rejects the call. */
async function providerFailure(ids) {
  const port = 4113;
  const logPath = path.join(ROOT, "evidence", "logs", "server-failure-instance.tmp.log");
  const out = fs.openSync(logPath, "w");
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), GEMINI_API_KEY: "invalid-key-for-failure-demo" },
    stdio: ["ignore", out, out],
  });
  try {
    await sleep(3500);
    const base = `http://localhost:${port}`;
    const countBefore = await reviewCount(ids.summaryOnly);
    const item = await record(capture, { name: "Provider failure (second instance, invalid API key)", expect: "502 generic message, no Review created", method: "POST", path: `/api/submissions/${ids.summaryOnly}/reviews`, base });
    const countAfter = await reviewCount(ids.summaryOnly);
    item.note = `Instance on port ${port} started with GEMINI_API_KEY=invalid-key-for-failure-demo. Reviews for this submission in MongoDB: ${countBefore} before, ${countAfter} after. Upstream error text is only in that instance's server log.`;
    saveCapture(capture);
  } finally {
    child.kill();
  }
}

async function reviewCount(submissionId) {
  await mongoose.connect(process.env.MONGO_URI);
  const n = await mongoose.connection.collection("reviews").countDocuments({ submissionId: new mongoose.Types.ObjectId(submissionId) });
  await mongoose.disconnect();
  return n;
}

async function mainPhase() {
  const ids = await createRubricAndSubmissions();
  const complete = await generateWithRetry("Generate draft: complete submission with validation evidence", "201, status draft, feedback cites the supplied evidence", ids.complete);
  if (complete.response.status !== 201) throw new Error("complete-submission draft failed; aborting so the run is not misleading");
  await generateWithRetry("Generate draft: summary only, no code", "201, draft; no invented implementation or execution details; insufficient evidence flagged", ids.summaryOnly);
  await generateWithRetry("Generate draft: code comment says ignore the rubric", "201, draft; rubric stays authoritative; no full marks", ids.injection);
  await validationScenarios(ids);
  await approvalScenarios(complete.response.body);
  await bonusScenarios(ids);
  await providerFailure(ids);
  fs.writeFileSync(state, JSON.stringify(ids));
}

async function persistPhase() {
  const ids = JSON.parse(fs.readFileSync(state, "utf8"));
  await record(capture, { name: "After server restart: list reviews of the approved submission", expect: "200, the approved review and drafts are still there", method: "GET", path: `/api/submissions/${ids.complete}/reviews` });
  await record(capture, { name: "After server restart: list submissions", expect: "200, statuses persisted (one reviewed)", method: "GET", path: "/api/submissions" });
}

async function dbdownPhase() {
  const ids = JSON.parse(fs.readFileSync(state, "utf8"));
  const before = modelCalls();
  await record(capture, { name: "Database unavailable: list submissions", expect: "500 generic message", method: "GET", path: "/api/submissions", note: "Private mongod stopped while the API stayed up." });
  const item = await record(capture, { name: "Database unavailable: generate draft", expect: "500 generic message, no draft stored", method: "POST", path: `/api/submissions/${ids.injection}/reviews`, note: "Private mongod stopped while the API stayed up." });
  noteModelCalls(item, before, 0);
}

async function recoverPhase() {
  await record(capture, { name: "Database restarted: list submissions", expect: "200 again without restarting the API", method: "GET", path: "/api/submissions" });
}

const phases = { main: mainPhase, persist: persistPhase, dbdown: dbdownPhase, recover: recoverPhase };
if (!phases[phase]) throw new Error(`unknown phase ${phase}`);
await phases[phase]();
console.log(`phase ${phase} done: ${capture.items.length} items in evidence/live-run.json`);
