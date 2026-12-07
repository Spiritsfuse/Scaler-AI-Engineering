import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";

const silentLogger = { info() {}, error() {}, warn() {} };

/** Starts the app on a random port with the given fake model and returns a JSON poster. */
async function startServer(generateReply) {
  const app = createApp({ generateReply, logger: silentLogger });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (body, raw = false) => {
    const res = await fetch(`${base}/support/reply`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { server, post };
}

const valid = { customerName: "Rahul", complaint: "I received a damaged product yesterday.", tone: "professional" };

describe("POST /support/reply", () => {
  let calls;
  let ctx;
  before(async () => {
    calls = [];
    ctx = await startServer(async (input) => {
      calls.push(input);
      return "  Dear Rahul, damaged products are eligible for replacement after verification.  ";
    });
  });
  after(() => ctx.server.close());

  test("200 returns only the trimmed response field", async () => {
    const { status, body } = await ctx.post(valid);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ["response"]);
    assert.match(body.response, /^Dear Rahul/);
  });

  test("tone is case-insensitive and normalised before reaching the model", async () => {
    calls.length = 0;
    const { status } = await ctx.post({ ...valid, tone: "Friendly" });
    assert.equal(status, 200);
    assert.equal(calls[0].tone, "friendly");
  });

  const badBodies = [
    ["empty complaint", { ...valid, complaint: "" }, "complaint"],
    ["whitespace complaint", { ...valid, complaint: "   " }, "complaint"],
    ["missing customerName", { complaint: valid.complaint, tone: "friendly" }, "customerName"],
    ["non-string complaint", { ...valid, complaint: 42 }, "complaint"],
    ["unsupported tone", { ...valid, tone: "sarcastic" }, "tone"],
    ["array body", [valid], "body"],
  ];
  for (const [name, body, field] of badBodies) {
    test(`400 for ${name} and the model is never called`, async () => {
      calls.length = 0;
      const res = await ctx.post(body);
      assert.equal(res.status, 400);
      assert.ok(res.body.details.some((d) => d.field === field), JSON.stringify(res.body));
      assert.equal(calls.length, 0);
    });
  }

  test("400 for malformed JSON", async () => {
    const res = await ctx.post("{ not json", true);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Request body must be valid JSON");
  });
});

describe("upstream failures", () => {
  test("502 when the model throws, without leaking the error", async () => {
    const ctx = await startServer(async () => {
      throw new Error("429 RESOURCE_EXHAUSTED secret-internal-detail");
    });
    try {
      const res = await ctx.post(valid);
      assert.equal(res.status, 502);
      assert.doesNotMatch(JSON.stringify(res.body), /secret-internal-detail/);
    } finally {
      ctx.server.close();
    }
  });

  test("502 when the model returns an empty answer", async () => {
    const ctx = await startServer(async () => "   ");
    try {
      const res = await ctx.post(valid);
      assert.equal(res.status, 502);
    } finally {
      ctx.server.close();
    }
  });
});
