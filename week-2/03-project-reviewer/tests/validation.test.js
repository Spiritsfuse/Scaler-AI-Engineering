import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, RUBRIC_BODY, submissionBody } from "./helpers.js";

const BAD_ID = "not-an-object-id";
const MISSING_ID = "64b7f0f0f0f0f0f0f0f0f0f0";

describe("rubric validation (400, nothing stored)", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  const cases = [
    ["missing title", { ...RUBRIC_BODY, title: undefined }, "title"],
    ["blank title", { ...RUBRIC_BODY, title: "   " }, "title"],
    ["too long title", { ...RUBRIC_BODY, title: "x".repeat(121) }, "title"],
    ["missing criteria", { ...RUBRIC_BODY, criteria: undefined }, "criteria"],
    ["empty criteria array", { ...RUBRIC_BODY, criteria: [] }, "criteria"],
    ["criteria not an array", { ...RUBRIC_BODY, criteria: "functionality" }, "criteria"],
    ["too many criteria", { ...RUBRIC_BODY, criteria: Array(11).fill({ name: "a", description: "b" }) }, "criteria"],
    ["criterion without name", { ...RUBRIC_BODY, criteria: [{ description: "d" }] }, "criteria.0.name"],
    ["criterion without description", { ...RUBRIC_BODY, criteria: [{ name: "n" }] }, "criteria.0.description"],
    ["blank assignmentInstructions", { ...RUBRIC_BODY, assignmentInstructions: " " }, "assignmentInstructions"],
    ["too long assignmentInstructions", { ...RUBRIC_BODY, assignmentInstructions: "x".repeat(2001) }, "assignmentInstructions"],
  ];
  for (const [name, body, field] of cases) {
    test(`400 for ${name}`, async () => {
      const { status, body: out } = await ctx.call("POST", "/api/rubrics", body);
      assert.equal(status, 400);
      assert.ok(out.details.some((d) => d.field === field), JSON.stringify(out.details));
      assert.equal((await ctx.call("GET", "/api/rubrics")).body.length, 0);
    });
  }

  test("400 for an array body", async () => {
    assert.equal((await ctx.call("POST", "/api/rubrics", [RUBRIC_BODY])).status, 400);
  });
});

describe("submission validation", () => {
  let ctx;
  let rubricId;
  before(async () => {
    ctx = await startTestApp();
    rubricId = (await ctx.call("POST", "/api/rubrics", RUBRIC_BODY)).body._id;
  });
  after(() => ctx.close());

  const cases = [
    ["missing rubricId", { rubricId: undefined }, "rubricId"],
    ["invalid rubricId", { rubricId: BAD_ID }, "rubricId"],
    ["numeric rubricId", { rubricId: 12 }, "rubricId"],
    ["missing projectName", { projectName: undefined }, "projectName"],
    ["blank summary", { summary: "  " }, "summary"],
    ["too long summary", { summary: "x".repeat(3001) }, "summary"],
    ["too long codeExcerpt", { codeExcerpt: "x".repeat(6001) }, "codeExcerpt"],
    ["non-string codeExcerpt", { codeExcerpt: 5 }, "codeExcerpt"],
  ];
  for (const [name, overrides, field] of cases) {
    test(`400 for ${name}`, async () => {
      const { status, body } = await ctx.call("POST", "/api/submissions", submissionBody(rubricId, overrides));
      assert.equal(status, 400);
      assert.ok(body.details.some((d) => d.field === field), JSON.stringify(body.details));
      assert.equal((await ctx.call("GET", "/api/submissions")).body.length, 0);
    });
  }

  test("404 when the rubric does not exist", async () => {
    const { status, body } = await ctx.call("POST", "/api/submissions", submissionBody(MISSING_ID));
    assert.equal(status, 404);
    assert.equal(body.error, "Rubric not found");
  });

  test("201 without codeExcerpt (summary only) stores an empty excerpt and pending status", async () => {
    const { codeExcerpt: _omit, ...body } = submissionBody(rubricId);
    const { status, body: out } = await ctx.call("POST", "/api/submissions", body);
    assert.equal(status, 201);
    assert.equal(out.codeExcerpt, "");
    assert.equal(out.status, "pending");
  });

  test("client cannot set the status on create", async () => {
    const { body } = await ctx.call("POST", "/api/submissions", submissionBody(rubricId, { status: "reviewed" }));
    assert.equal(body.status, "pending");
  });
});

describe("id validation on review routes (400, model never called)", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  test("POST /submissions/:id/reviews with an invalid id", async () => {
    assert.equal((await ctx.call("POST", `/api/submissions/${BAD_ID}/reviews`)).status, 400);
    assert.equal(ctx.calls.length, 0);
  });
  test("GET /submissions/:id/reviews with an invalid id", async () => {
    assert.equal((await ctx.call("GET", `/api/submissions/${BAD_ID}/reviews`)).status, 400);
  });
  test("PATCH /reviews/:id/approve with an invalid id", async () => {
    assert.equal((await ctx.call("PATCH", `/api/reviews/${BAD_ID}/approve`, { finalFeedback: "ok" })).status, 400);
  });
  test("a 24-character non-hex id is rejected", async () => {
    assert.equal((await ctx.call("GET", `/api/submissions/${"z".repeat(24)}/reviews`)).status, 400);
  });
});

describe("transport errors", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  test("malformed JSON gives 400", async () => {
    const { status, body } = await ctx.call("POST", "/api/rubrics", "{not json", true);
    assert.equal(status, 400);
    assert.equal(body.error, "Request body must be valid JSON");
  });
  test("oversized body gives 413", async () => {
    const { status } = await ctx.call("POST", "/api/rubrics", { ...RUBRIC_BODY, assignmentInstructions: "x".repeat(60000) });
    assert.equal(status, 413);
  });
  test("unknown route gives a JSON 404", async () => {
    const { status, body } = await ctx.call("GET", "/api/nope");
    assert.equal(status, 404);
    assert.equal(body.error, "Route not found");
  });
});
