import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { startTestApp } from "./helpers.js";
import { Rubric } from "../src/models/Rubric.js";
import { Review } from "../src/models/Review.js";

const SECRET_UPSTREAM = "UPSTREAM-DETAIL-xyz stack at provider.js:99";

async function expect502(behaviour, expectedText) {
  const ctx = await startTestApp(behaviour);
  try {
    const { submission } = await ctx.seed();
    const { status, body } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
    assert.equal(status, 502);
    assert.match(body.error, expectedText);
    assert.ok(!JSON.stringify(body).includes("UPSTREAM-DETAIL"), "upstream text leaked to the client");
    assert.equal(await Review.countDocuments(), 0, "a review was created after a failed model call");
    return ctx;
  } finally {
    await ctx.close();
  }
}

describe("model failures create no review", () => {
  test("model throws -> 502, no leak, no Review", async () => {
    await expect502(async () => {
      throw new Error(`${SECRET_UPSTREAM}\nsecond line`);
    }, /unavailable/);
  });

  test("model returns empty text -> 502, no Review", () =>
    expect502(async () => new AIMessage("   \n"), /empty answer/));

  test("model returns only a thought part -> 502, no Review", () =>
    expect502(async () => new AIMessage({ content: [{ type: "text", text: "hidden reasoning", thought: true }] }), /empty answer/));

  test("array content parts are joined and thought parts skipped on success", async () => {
    const ctx = await startTestApp(async () =>
      new AIMessage({ content: [{ type: "text", text: "secret thought", thought: true }, { type: "text", text: "Criterion: Functionality ok" }] })
    );
    try {
      const { submission } = await ctx.seed();
      const { status, body } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
      assert.equal(status, 201);
      assert.equal(body.draftFeedback, "Criterion: Functionality ok");
    } finally {
      await ctx.close();
    }
  });
});

describe("database failures", () => {
  let ctx;
  before(async () => {
    ctx = await startTestApp();
  });
  after(() => ctx.close());

  test("database error on a read gives a safe 500 without internals", async () => {
    const original = Rubric.find;
    Rubric.find = () => {
      throw new Error("connection pool destroyed: mongodb://secret-host:27017");
    };
    try {
      const { status, body } = await ctx.call("GET", "/api/rubrics");
      assert.equal(status, 500);
      assert.deepEqual(body, { error: "Internal server error" });
      assert.ok(ctx.logs.some((l) => l.includes("500")));
    } finally {
      Rubric.find = original;
    }
  });

  test("database error while saving the draft gives 500 and no draft", async () => {
    const { submission } = await ctx.seed();
    const original = Review.create;
    Review.create = async () => {
      throw new Error("write failed");
    };
    try {
      const { status } = await ctx.call("POST", `/api/submissions/${submission._id}/reviews`);
      assert.equal(status, 500);
    } finally {
      Review.create = original;
    }
    assert.equal(await Review.countDocuments(), 0);
  });
});
