import { test, describe, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AIMessage } from "@langchain/core/messages";
import StudyGoal from "../src/models/StudyGoal.js";
import StudyPlan from "../src/models/StudyPlan.js";
import { connectTestDb, disposeTestDb } from "./helpers/mongo.js";
import { startServer, goalBody, PLAN_TEXT } from "./helpers/testServer.js";

const UNKNOWN_ID = "64b000000000000000000000";
let ctx;

before(async () => {
  await connectTestDb();
  ctx = await startServer();
});
after(async () => {
  ctx.server.close();
  await disposeTestDb();
});
beforeEach(async () => {
  await Promise.all([StudyGoal.deleteMany({}), StudyPlan.deleteMany({})]);
  ctx.calls.length = 0;
  ctx.logs.length = 0;
});

const makeGoal = (offsetDays, overrides) => StudyGoal.create(goalBody(offsetDays, overrides));
const planCount = () => StudyPlan.countDocuments();
const previewOf = async (goal) => (await ctx.post("/api/plans/preview", { goalId: String(goal._id) })).body;
const confirmBody = (preview, overrides = {}) => ({
  goalId: preview.goalId,
  goalVersion: preview.goalVersion,
  generatedPlan: preview.generatedPlan,
  ...overrides,
});

describe("POST /api/plans/preview", () => {
  test("goal four days ahead at 1.5 h/day: 5 days, 7.5 h, goalVersion = updatedAt, no DB write", async () => {
    const goal = await makeGoal(4);
    const { status, body } = await ctx.post("/api/plans/preview", { goalId: String(goal._id) });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ["availableHours", "days", "generatedPlan", "goalId", "goalVersion"]);
    assert.equal(body.goalId, String(goal._id));
    assert.equal(body.days, 5);
    assert.equal(body.availableHours, 7.5);
    assert.equal(body.goalVersion, goal.updatedAt.toISOString());
    assert.equal(body.generatedPlan, PLAN_TEXT);
    assert.equal(await planCount(), 0);
  });

  test("deadline today gives a one-day plan", async () => {
    const goal = await makeGoal(0);
    const { status, body } = await ctx.post("/api/plans/preview", { goalId: String(goal._id) });
    assert.equal(status, 200);
    assert.equal(body.days, 1);
    assert.equal(body.availableHours, 1.5);
  });

  test("prompt carries DB-derived facts, not client input", async () => {
    const goal = await makeGoal(4);
    await ctx.post("/api/plans/preview", { goalId: String(goal._id), days: 99, hoursPerDay: 20, deadline: "2030-01-01" });
    const human = String(ctx.calls[0][1].content);
    assert.match(human, /Available days \(inclusive of start date and deadline\): 5/);
    assert.match(human, /Total study hours available: 7\.5/);
    assert.match(human, /Topics: Hooks; Routing; Redux/);
    assert.doesNotMatch(human, /99|2030/);
  });

  test("past deadline: 400, model never called, nothing saved", async () => {
    const goal = await makeGoal(-1);
    const { status, body } = await ctx.post("/api/plans/preview", { goalId: String(goal._id) });
    assert.equal(status, 400);
    assert.match(body.error, /already passed/);
    assert.equal(ctx.calls.length, 0);
    assert.equal(await planCount(), 0);
  });

  test("31 days: 400, model never called; 30 days is accepted", async () => {
    const tooLong = await makeGoal(30);
    const res = await ctx.post("/api/plans/preview", { goalId: String(tooLong._id) });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /at most 30 days/);
    assert.equal(ctx.calls.length, 0);

    const ok = await makeGoal(29);
    const accepted = await ctx.post("/api/plans/preview", { goalId: String(ok._id) });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.days, 30);
    assert.equal(ctx.calls.length, 1);
  });

  test("preview twice (regenerate) creates no StudyPlan and calls the model each time", async () => {
    const goal = await makeGoal(4);
    await previewOf(goal);
    await previewOf(goal);
    assert.equal(ctx.calls.length, 2);
    assert.equal(await planCount(), 0);
  });

  test("invalid goalId formats: 400, model not called", async () => {
    for (const goalId of ["abc", "", 123, null, "64b00000000000000000000z", "64b0000000000000000000001"]) {
      const { status, body } = await ctx.post("/api/plans/preview", { goalId });
      assert.equal(status, 400, `goalId ${JSON.stringify(goalId)}`);
      assert.equal(body.error, "Invalid request");
    }
    assert.equal((await ctx.post("/api/plans/preview", {})).status, 400);
    assert.equal((await ctx.post("/api/plans/preview", [1])).status, 400);
    assert.equal(ctx.calls.length, 0);
  });

  test("unknown but well-formed id: 404, model not called", async () => {
    const { status, body } = await ctx.post("/api/plans/preview", { goalId: UNKNOWN_ID });
    assert.equal(status, 404);
    assert.equal(body.error, "Study goal not found");
    assert.equal(ctx.calls.length, 0);
  });

  test("model throws: 502, generic message, upstream text not leaked, nothing saved", async () => {
    const failing = await startServer({
      behaviour: async () => {
        throw new Error("UPSTREAM-SECRET-DETAIL 429 quota");
      },
    });
    const goal = await makeGoal(4);
    const { status, body } = await failing.post("/api/plans/preview", { goalId: String(goal._id) });
    failing.server.close();
    assert.equal(status, 502);
    assert.doesNotMatch(JSON.stringify(body), /UPSTREAM-SECRET|429/);
    assert.ok(failing.logs.some((l) => l.includes("502 upstream failure")));
    assert.equal(await planCount(), 0);
  });

  for (const [name, reply] of [
    ["empty string", ""],
    ["whitespace only", " \n\t "],
    ["only thought parts", [{ type: "text", text: "secret reasoning", thought: true }]],
  ]) {
    test(`model returns ${name}: 502, nothing saved`, async () => {
      const empty = await startServer({ behaviour: async () => new AIMessage({ content: reply }) });
      const goal = await makeGoal(4);
      const { status, body } = await empty.post("/api/plans/preview", { goalId: String(goal._id) });
      empty.server.close();
      assert.equal(status, 502);
      assert.match(body.error, /empty plan/);
      assert.equal(await planCount(), 0);
    });
  }

  test("array content: thought parts are skipped", async () => {
    const parts = await startServer({
      behaviour: async () =>
        new AIMessage({ content: [{ type: "text", text: "hidden", thought: true }, { type: "text", text: "Day 1: real plan" }] }),
    });
    const goal = await makeGoal(0);
    const { body } = await parts.post("/api/plans/preview", { goalId: String(goal._id) });
    parts.server.close();
    assert.equal(body.generatedPlan, "Day 1: real plan");
  });

  test("database error while loading the goal: 500, generic body, model not called", async (t) => {
    t.mock.method(StudyGoal, "findById", async () => {
      throw Object.assign(new Error("connection reset by peer SECRET-HOST"), { name: "MongoNetworkError" });
    });
    const { status, body } = await ctx.post("/api/plans/preview", { goalId: UNKNOWN_ID });
    assert.equal(status, 500);
    assert.deepEqual(body, { error: "Internal server error" });
    assert.equal(ctx.calls.length, 0);
  });

  test("a different 'today' changes the window (injectable clock)", async () => {
    const later = await startServer({ now: () => new Date("2026-12-17T23:00:00Z") });
    const goal = await makeGoal(4); // deadline 2026-12-19
    const { body } = await later.post("/api/plans/preview", { goalId: String(goal._id) });
    later.server.close();
    assert.equal(body.days, 3);
    assert.equal(body.availableHours, 4.5);
  });
});

describe("POST /api/plans/confirm", () => {
  test("saves one ai plan with the right goalId and the approved text; no model call", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    ctx.calls.length = 0;
    const { status, body, headers } = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal(status, 201);
    assert.equal(body.source, "ai");
    assert.equal(body.goalId, String(goal._id));
    assert.equal(body.generatedPlan, preview.generatedPlan);
    assert.equal(body.title, "AI Study Plan: React fundamentals");
    assert.equal("draftKey" in body, false);
    assert.equal(headers.get("idempotent-replay"), null);
    assert.equal(ctx.calls.length, 0, "confirm must not call the model");
    assert.equal(await planCount(), 1);
    const saved = await StudyPlan.findOne();
    assert.equal(String(saved.goalId), String(goal._id));
    assert.equal(saved.source, "ai");
  });

  test("an edited draft is saved exactly as approved", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const edited = `${preview.generatedPlan}\nExtra revision note by the student`;
    const { status, body } = await ctx.post("/api/plans/confirm", confirmBody(preview, { generatedPlan: edited }));
    assert.equal(status, 201);
    assert.equal(body.generatedPlan, edited);
  });

  test("goal edited after preview: 409 and nothing saved; a fresh preview then works", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const edit = await ctx.patch(`/api/goals/${goal._id}`, { hoursPerDay: 2 });
    assert.equal(edit.status, 200);
    const stale = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal(stale.status, 409);
    assert.match(stale.body.error, /new preview/);
    assert.equal(await planCount(), 0);

    const fresh = await previewOf(goal);
    assert.equal(fresh.availableHours, 10);
    assert.notEqual(fresh.goalVersion, preview.goalVersion);
    assert.equal((await ctx.post("/api/plans/confirm", confirmBody(fresh))).status, 201);
  });

  test("goalVersion in a different but equivalent ISO format is accepted", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const { status } = await ctx.post("/api/plans/confirm", confirmBody(preview, { goalVersion: goal.updatedAt.toISOString().replace("Z", "+00:00") }));
    assert.equal(status, 201);
  });

  test("deadline passes between preview and confirm: 400 (date revalidated)", async () => {
    const goal = await makeGoal(0);
    const preview = await previewOf(goal);
    const tomorrow = await startServer({ now: () => new Date("2026-12-16T08:00:00Z") });
    const { status, body } = await tomorrow.post("/api/plans/confirm", confirmBody(preview));
    tomorrow.server.close();
    assert.equal(status, 400);
    assert.match(body.error, /already passed/);
    assert.equal(await planCount(), 0);
  });

  test("invalid goalId: 400; unknown valid id: 404", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    assert.equal((await ctx.post("/api/plans/confirm", confirmBody(preview, { goalId: "nope" }))).status, 400);
    const missing = await ctx.post("/api/plans/confirm", confirmBody(preview, { goalId: UNKNOWN_ID }));
    assert.equal(missing.status, 404);
    assert.equal(await planCount(), 0);
  });

  const invalidBodies = [
    ["missing goalVersion", (p) => ({ goalId: p.goalId, generatedPlan: p.generatedPlan })],
    ["non-date goalVersion", (p) => ({ ...p, goalVersion: "yesterday-ish" })],
    ["numeric goalVersion", (p) => ({ ...p, goalVersion: 123 })],
    ["missing generatedPlan", (p) => ({ goalId: p.goalId, goalVersion: p.goalVersion })],
    ["empty generatedPlan", (p) => ({ ...p, generatedPlan: "" })],
    ["blank generatedPlan", (p) => ({ ...p, generatedPlan: " \n\t " })],
    ["non-string generatedPlan", (p) => ({ ...p, generatedPlan: ["Day 1"] })],
    ["generatedPlan over 50,000 characters", (p) => ({ ...p, generatedPlan: "x".repeat(50_001) })],
  ];
  for (const [name, build] of invalidBodies) {
    test(`400 for ${name}, nothing saved`, async () => {
      const goal = await makeGoal(4);
      const preview = await previewOf(goal);
      const { status, body } = await ctx.post("/api/plans/confirm", build(preview));
      assert.equal(status, 400);
      assert.equal(body.error, "Invalid request");
      assert.ok(Array.isArray(body.details) && body.details.length > 0);
      assert.equal(await planCount(), 0);
    });
  }

  test("exactly 50,000 characters is accepted", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const { status } = await ctx.post("/api/plans/confirm", confirmBody(preview, { generatedPlan: "x".repeat(50_000) }));
    assert.equal(status, 201);
  });

  test("database error while saving: 500, generic body", async (t) => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    t.mock.method(StudyPlan, "create", async () => {
      throw Object.assign(new Error("write failed SECRET-HOST"), { name: "MongoServerError" });
    });
    const { status, body } = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal(status, 500);
    assert.deepEqual(body, { error: "Internal server error" });
    assert.equal(await planCount(), 0);
  });
});

describe("bonus: duplicate confirmation", () => {
  test("second confirm of the same approved draft returns the same plan, 200, no second document", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const first = await ctx.post("/api/plans/confirm", confirmBody(preview));
    const second = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.headers.get("idempotent-replay"), "true");
    assert.equal(second.body._id, first.body._id);
    assert.equal(await planCount(), 1);
  });

  test("parallel identical confirms save exactly one plan", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const results = await Promise.all(Array.from({ length: 6 }, () => ctx.post("/api/plans/confirm", confirmBody(preview))));
    assert.ok(results.every((r) => r.status === 200 || r.status === 201));
    assert.equal(new Set(results.map((r) => r.body._id)).size, 1);
    assert.equal(await planCount(), 1);
  });

  test("a different draft text (student edit) is a new plan; regenerated preview text too", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    await ctx.post("/api/plans/confirm", confirmBody(preview));
    const other = await ctx.post("/api/plans/confirm", confirmBody(preview, { generatedPlan: `${preview.generatedPlan} edited` }));
    assert.equal(other.status, 201);
    assert.equal(await planCount(), 2);
  });

  test("after the saved plan is deleted, the same draft can be confirmed again", async () => {
    const goal = await makeGoal(4);
    const preview = await previewOf(goal);
    const first = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal((await ctx.del(`/api/plans/${first.body._id}`)).status, 204);
    const again = await ctx.post("/api/plans/confirm", confirmBody(preview));
    assert.equal(again.status, 201);
  });

  test("manual plans (no draftKey) are unaffected by the unique index", async () => {
    const goal = await makeGoal(4);
    const body = { goalId: String(goal._id), title: "Manual" };
    assert.equal((await ctx.post("/api/plans", body)).status, 201);
    assert.equal((await ctx.post("/api/plans", body)).status, 201);
    assert.equal(await planCount(), 2);
  });
});

describe("retired route", () => {
  test("POST /api/plans/generate is gone (410), calls no model and saves nothing", async () => {
    const goal = await makeGoal(4);
    const { status, body } = await ctx.post("/api/plans/generate", { goalId: String(goal._id) });
    assert.equal(status, 410);
    assert.match(body.error, /preview/);
    assert.equal(ctx.calls.length, 0);
    assert.equal(await planCount(), 0);
  });
});

test("sanity: tests ran against a real mongoose connection", () => assert.equal(mongoose.connection.readyState, 1));
