import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import StudyGoal from "../src/models/StudyGoal.js";
import StudyPlan from "../src/models/StudyPlan.js";
import { connectTestDb, disposeTestDb } from "./helpers/mongo.js";
import { startServer, goalBody } from "./helpers/testServer.js";

const UNKNOWN_ID = "64b000000000000000000000";
let ctx;

before(async () => {
  await connectTestDb();
  ctx = await startServer({ behaviour: async () => new AIMessage("An answer.") });
});
after(async () => {
  ctx.server.close();
  await disposeTestDb();
});
beforeEach(async () => {
  await Promise.all([StudyGoal.deleteMany({}), StudyPlan.deleteMany({})]);
  ctx.calls.length = 0;
});

const goalPayload = { subject: "React", topics: ["Hooks"], deadline: "2026-12-19", hoursPerDay: 1.5, proficiency: "Beginner" };

describe("goals CRUD (kept from StudyPilot, now validated)", () => {
  test("create, list, update, delete", async () => {
    const created = await ctx.post("/api/goals", goalPayload);
    assert.equal(created.status, 201);
    assert.equal(created.body.status, "active");
    assert.equal(created.body.deadline, "2026-12-19T00:00:00.000Z");
    assert.equal((await ctx.get("/api/goals")).body.length, 1);
    const updated = await ctx.patch(`/api/goals/${created.body._id}`, { hoursPerDay: 2 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.hoursPerDay, 2);
    assert.notEqual(updated.body.updatedAt, created.body.updatedAt);
    assert.equal((await ctx.del(`/api/goals/${created.body._id}`)).status, 204);
  });

  const bad = [
    ["missing subject", { ...goalPayload, subject: undefined }],
    ["blank subject", { ...goalPayload, subject: "  " }],
    ["no topics", { ...goalPayload, topics: [] }],
    ["blank topic", { ...goalPayload, topics: [" "] }],
    ["bad deadline", { ...goalPayload, deadline: "tomorrow" }],
    ["hours too low", { ...goalPayload, hoursPerDay: 0.1 }],
    ["hours as string", { ...goalPayload, hoursPerDay: "2" }],
    ["bad proficiency", { ...goalPayload, proficiency: "Expert" }],
  ];
  for (const [name, body] of bad) {
    test(`create rejects ${name}`, async () => {
      const { status, body: out } = await ctx.post("/api/goals", body);
      assert.equal(status, 400);
      assert.equal(out.error, "Invalid request");
      assert.equal((await ctx.get("/api/goals")).body.length, 0);
    });
  }

  test("update: empty body 400, invalid id 400, unknown id 404", async () => {
    const goal = await StudyGoal.create(goalBody(4));
    assert.equal((await ctx.patch(`/api/goals/${goal._id}`, {})).status, 400);
    assert.equal((await ctx.patch("/api/goals/not-an-id", { hoursPerDay: 2 })).status, 400);
    assert.equal((await ctx.patch(`/api/goals/${UNKNOWN_ID}`, { hoursPerDay: 2 })).status, 404);
  });

  test("delete is refused (409) while plans exist", async () => {
    const goal = await StudyGoal.create(goalBody(4));
    await StudyPlan.create({ goalId: goal._id, title: "Plan" });
    assert.equal((await ctx.del(`/api/goals/${goal._id}`)).status, 409);
    assert.equal((await ctx.del(`/api/goals/${UNKNOWN_ID}`)).status, 404);
    assert.equal((await ctx.del("/api/goals/zzz")).status, 400);
  });
});

describe("plans CRUD", () => {
  test("manual plan lifecycle with tasks", async () => {
    const goal = await StudyGoal.create(goalBody(4));
    const created = await ctx.post("/api/plans", { goalId: String(goal._id), title: "Mine", tasks: [{ title: "Read docs" }] });
    assert.equal(created.status, 201);
    assert.equal(created.body.source, "manual");
    const id = created.body._id;
    const toggled = await ctx.patch(`/api/plans/${id}`, { tasks: [{ _id: created.body.tasks[0]._id, title: "Read docs", completed: true }] });
    assert.equal(toggled.body.tasks[0].completed, true);
    assert.equal(toggled.body.tasks[0]._id, created.body.tasks[0]._id);
    const listed = await ctx.get("/api/plans");
    assert.equal(listed.body[0].goalId.subject, "React fundamentals");
    assert.equal((await ctx.get(`/api/plans/${id}`)).status, 200);
    assert.equal((await ctx.del(`/api/plans/${id}`)).status, 204);
    assert.equal((await ctx.get(`/api/plans/${id}`)).status, 404);
  });

  test("a client cannot create an ai plan through the manual endpoint", async () => {
    const goal = await StudyGoal.create(goalBody(4));
    const { body } = await ctx.post("/api/plans", { goalId: String(goal._id), title: "Sneaky", source: "ai" });
    assert.equal(body.source, "manual");
  });

  test("validation: bad goalId 400, unknown goal 404, oversized plan 400, empty patch 400, bad ids 400", async () => {
    const goal = await StudyGoal.create(goalBody(4));
    assert.equal((await ctx.post("/api/plans", { goalId: "x", title: "T" })).status, 400);
    assert.equal((await ctx.post("/api/plans", { goalId: UNKNOWN_ID, title: "T" })).status, 404);
    assert.equal((await ctx.post("/api/plans", { goalId: String(goal._id), title: "T", generatedPlan: "x".repeat(50_001) })).status, 400);
    assert.equal((await ctx.post("/api/plans", { goalId: String(goal._id), title: "" })).status, 400);
    assert.equal((await ctx.patch(`/api/plans/${UNKNOWN_ID}`, { title: "New" })).status, 404);
    assert.equal((await ctx.patch("/api/plans/bad", { title: "New" })).status, 400);
    assert.equal((await ctx.patch(`/api/plans/${UNKNOWN_ID}`, {})).status, 400);
    assert.equal((await ctx.del("/api/plans/bad")).status, 400);
  });
});

describe("stateless chat (no memory)", () => {
  test("answers a question with a fresh [system, human] call each time", async () => {
    const first = await ctx.post("/api/ai/chat", { prompt: "What is a closure?", conversationId: "abc" });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { response: "An answer." });
    await ctx.post("/api/ai/chat", { prompt: "And a promise?" });
    assert.equal(ctx.calls.length, 2);
    for (const messages of ctx.calls) {
      assert.equal(messages.length, 2);
      assert.equal(messages[0]._getType(), "system");
      assert.equal(messages[1]._getType(), "human");
    }
    assert.doesNotMatch(String(ctx.calls[1][1].content), /closure/);
  });

  test("blank, missing or non-string prompt: 400 and no model call", async () => {
    for (const body of [{}, { prompt: "  " }, { prompt: 5 }, { prompt: "x".repeat(4001) }]) {
      assert.equal((await ctx.post("/api/ai/chat", body)).status, 400);
    }
    assert.equal(ctx.calls.length, 0);
  });

  test("model failure: 502 without leaking the upstream text", async () => {
    const failing = await startServer({
      behaviour: async () => {
        throw new Error("LEAKY upstream detail");
      },
    });
    const { status, body } = await failing.post("/api/ai/chat", { prompt: "Hi" });
    failing.server.close();
    assert.equal(status, 502);
    assert.doesNotMatch(JSON.stringify(body), /LEAKY/);
  });

  test("empty model answer: 502", async () => {
    const empty = await startServer({ behaviour: async () => new AIMessage("") });
    assert.equal((await empty.post("/api/ai/chat", { prompt: "Hi" })).status, 502);
    empty.server.close();
  });
});

describe("transport-level errors", () => {
  test("malformed JSON is 400", async () => {
    const { status, body } = await ctx.post("/api/plans/preview", '{"goalId": ', true);
    assert.equal(status, 400);
    assert.equal(body.error, "Request body must be valid JSON");
  });
  test("oversized body is 413", async () => {
    const { status } = await ctx.post("/api/plans/confirm", JSON.stringify({ generatedPlan: "x".repeat(300_000) }), true);
    assert.equal(status, 413);
  });
  test("unknown route is a JSON 404", async () => {
    const { status, body } = await ctx.get("/api/nope");
    assert.equal(status, 404);
    assert.deepEqual(body, { error: "Route not found" });
  });
  test("health check", async () => assert.deepEqual((await ctx.get("/health")).body, { status: "ok" }));
});
