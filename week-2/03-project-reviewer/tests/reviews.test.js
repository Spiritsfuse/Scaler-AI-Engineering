import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { startTestApp, GOOD_DRAFT } from "./helpers.js";

const MISSING_ID = "64b7f0f0f0f0f0f0f0f0f0f0";

describe("generate a draft", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  test("201: draft is persisted, not approved, finalFeedback absent, submission stays pending", async () => {
    const { submission } = await ctx.seed();
    const { status, body } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    assert.equal(status, 201);
    assert.equal(body.status, "draft");
    assert.equal(body.draftFeedback, GOOD_DRAFT);
    assert.equal(body.finalFeedback, undefined);
    assert.equal(body.submissionId, submission._id);
    assert.equal(body.modelName, "fake-model");
    assert.deepEqual(body.warnings, []);
    const list = (await ctx.call("GET", "/api/submissions")).body;
    assert.equal(list.find((s) => s._id === submission._id).status, "pending");
  });

  test("404 for a missing submission, model not called", async () => {
    const before = ctx.calls.length;
    const { status, body } = await ctx.call("POST", `/api/submissions/${MISSING_ID}/reviews`);
    assert.equal(status, 404);
    assert.equal(body.error, "Submission not found");
    assert.equal(ctx.calls.length, before);
  });

  test("404 when the submission's rubric no longer exists, model not called", async () => {
    const { rubric, submission } = await ctx.seed();
    const { Rubric } = await import("../src/models/Rubric.js");
    await Rubric.deleteOne({ _id: rubric._id });
    const before = ctx.calls.length;
    const { status, body } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    assert.equal(status, 404);
    assert.equal(body.error, "Rubric not found");
    assert.equal(ctx.calls.length, before);
  });
});

describe("advisory warnings", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp(async () => new AIMessage("Criterion: Functionality\nI ran the tests. Grade: 9/10"));
  });
  after(() => ctx.close());

  test("stored on the draft when it grades or claims execution, but the draft is still created", async () => {
    const { submission } = await ctx.seed();
    const { status, body } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    assert.equal(status, 201);
    assert.ok(body.warnings.length >= 3, JSON.stringify(body.warnings));
  });
});

describe("approve", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  async function draftFor(overrides) {
    const { submission } = await ctx.seed(overrides);
    const review = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    return { submission, review };
  }
  const approve = (id, finalFeedback) => ctx.call("PATCH", `/api/reviews/${id}/approve`, { finalFeedback });

  test("200: final text saved separately, draft untouched, review approved, submission reviewed", async () => {
    const { submission, review } = await draftFor();
    const { status, body } = await approve(review._id, "  Edited by the instructor.  ");
    assert.equal(status, 200);
    assert.equal(body.status, "approved");
    assert.equal(body.finalFeedback, "Edited by the instructor.");
    assert.equal(body.draftFeedback, GOOD_DRAFT);
    assert.ok(body.approvedAt);
    const list = (await ctx.call("GET", "/api/submissions")).body;
    assert.equal(list.find((s) => s._id === submission._id).status, "reviewed");
  });

  test("a draft alone never changes the submission and approval is the only way to approve", async () => {
    const { submission } = await draftFor();
    const reviews = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body;
    assert.equal(reviews[0].status, "draft");
    const list = (await ctx.call("GET", "/api/submissions")).body;
    assert.equal(list.find((s) => s._id === submission._id).status, "pending");
  });

  test("409 when approving the same review twice; the first final text is kept", async () => {
    const { review } = await draftFor();
    assert.equal((await approve(review._id, "First")).status, 200);
    const second = await approve(review._id, "Second");
    assert.equal(second.status, 409);
    const stored = (await ctx.call("GET", `/api/submissions/${review.submissionId}/reviews`)).body[0];
    assert.equal(stored.finalFeedback, "First");
  });

  test("two concurrent approvals: exactly one 200 and one 409", async () => {
    const { review } = await draftFor();
    const results = await Promise.all([approve(review._id, "A"), approve(review._id, "B")]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });

  const invalid = [
    ["missing finalFeedback", undefined],
    ["empty finalFeedback", ""],
    ["whitespace finalFeedback", "   \n"],
    ["non-string finalFeedback", 12],
    ["oversized finalFeedback", "x".repeat(5001)],
  ];
  for (const [name, value] of invalid) {
    test(`400 for ${name}; review stays a draft`, async () => {
      const { submission, review } = await draftFor();
      const { status } = await approve(review._id, value);
      assert.equal(status, 400);
      const stored = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body[0];
      assert.equal(stored.status, "draft");
      assert.equal(stored.finalFeedback, undefined);
    });
  }

  test("404 for a missing review", async () => {
    assert.equal((await approve(MISSING_ID, "ok")).status, 404);
  });
});

describe("bonus: second draft for comparison", () => {
  let ctx;
  let n = 0;
  before(async () => {
    ctx = await startTestApp(async () => new AIMessage(`${GOOD_DRAFT}\n(variant ${++n})`));
  });
  after(() => ctx.close());

  test("a second draft is a new review; both are listed newest first", async () => {
    const { submission } = await ctx.seed();
    const first = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    const second = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    assert.notEqual(first._id, second._id);
    const list = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body;
    assert.deepEqual(list.map((r) => r._id), [second._id, first._id]);
  });

  test("a new draft after approval never overwrites the approved review", async () => {
    const { submission } = await ctx.seed();
    const first = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    await ctx.call("PATCH", `/api/reviews/${first._id}/approve`, { finalFeedback: "Final text" });
    const second = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    assert.equal(second.status, 201);
    assert.equal(second.body.status, "draft");
    const list = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body;
    const approved = list.find((r) => r._id === first._id);
    assert.equal(approved.status, "approved");
    assert.equal(approved.finalFeedback, "Final text");
    assert.equal(approved.draftFeedback, first.draftFeedback);
  });

  test("rule: only one approved review per submission; approving a second draft gives 409 and keeps it a draft", async () => {
    const { submission } = await ctx.seed();
    const a = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    const b = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    assert.equal((await ctx.call("PATCH", `/api/reviews/${a._id}/approve`, { finalFeedback: "A" })).status, 200);
    const res = await ctx.call("PATCH", `/api/reviews/${b._id}/approve`, { finalFeedback: "B" });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /already has an approved review/);
    const stored = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body.find((r) => r._id === b._id);
    assert.equal(stored.status, "draft");
  });

  test("concurrent approvals of two drafts: exactly one wins", async () => {
    const { submission } = await ctx.seed();
    const a = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    const b = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    const results = await Promise.all([
      ctx.call("PATCH", `/api/reviews/${a._id}/approve`, { finalFeedback: "A" }),
      ctx.call("PATCH", `/api/reviews/${b._id}/approve`, { finalFeedback: "B" }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });
});

describe("persistence and listing", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  test("GET reviews returns drafts and approved reviews; empty list for a submission without reviews", async () => {
    const { submission } = await ctx.seed();
    assert.deepEqual((await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body, []);
    const review = (await ctx.call("POST", `/api/submissions/${submission._id}/reviews`)).body;
    await ctx.call("PATCH", `/api/reviews/${review._id}/approve`, { finalFeedback: "Done" });
    await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    const list = (await ctx.call("GET", `/api/submissions/${submission._id}/reviews`)).body;
    assert.deepEqual(list.map((r) => r.status).sort(), ["approved", "draft"]);
  });

  test("GET reviews for a missing submission is 404", async () => {
    assert.equal((await ctx.call("GET", `/api/submissions/${MISSING_ID}/reviews`)).status, 404);
  });

  test("GET /rubrics and GET /submissions list stored records", async () => {
    await ctx.seed();
    assert.ok((await ctx.call("GET", "/api/rubrics")).body.length >= 1);
    assert.ok((await ctx.call("GET", "/api/submissions")).body.length >= 1);
  });
});
