import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createExpenseAgent } from "../src/agent/expenseAgent.js";
import { createExpenseStore } from "../src/expenseStore.js";
import { ScriptedChatModel, silentLogger } from "./helpers/scriptedModel.js";

async function start(model) {
  const store = createExpenseStore();
  const agent = createExpenseAgent({ model, store, logger: silentLogger });
  const server = await new Promise((resolve) => {
    const s = createApp({ agent, logger: silentLogger }).listen(0, () => resolve(s));
  });
  const url = `http://127.0.0.1:${server.address().port}/expenses/chat`;
  const post = async (body, raw = false) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { server, post, store };
}

describe("POST /expenses/chat with a fake model", () => {
  let ctx;
  let model;
  before(async () => {
    model = new ScriptedChatModel([
      { toolCalls: [{ name: "get_total_expenses", args: {} }] },
      { text: "You have spent INR 13,500." },
    ]);
    ctx = await start(model);
  });
  after(() => ctx.server.close());

  test("200 with only the response field", async () => {
    const { status, body } = await ctx.post({ prompt: "How much have I spent?" });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ["response"]);
    assert.match(body.response, /13,500/);
  });

  for (const [name, body] of [
    ["missing prompt", {}],
    ["blank prompt", { prompt: "   " }],
    ["non-string prompt", { prompt: ["a"] }],
    ["too long prompt", { prompt: "x".repeat(1001) }],
    ['authorizeWrite "yes"', { prompt: "add food 10", authorizeWrite: "yes" }],
    ["authorizeWrite 1", { prompt: "add food 10", authorizeWrite: 1 }],
  ]) {
    test(`400 for ${name} without calling the model`, async () => {
      const seen = model.seen.length;
      const res = await ctx.post(body);
      assert.equal(res.status, 400);
      assert.ok(Array.isArray(res.body.details));
      assert.equal(model.seen.length, seen);
    });
  }

  test("400 for malformed JSON", async () => {
    assert.equal((await ctx.post("{oops", true)).status, 400);
  });
});

test("authorizeWrite true reaches the tool; omitted does not", async () => {
  const add = { toolCalls: [{ name: "add_expense", args: { category: "food", amount: 200 } }] };
  const ctx = await start(new ScriptedChatModel([add, { text: "Added." }, add, { text: "Not authorized." }]));
  try {
    assert.equal((await ctx.post({ prompt: "add INR 200 food", authorizeWrite: true })).status, 200);
    assert.equal(ctx.store.getTotalExpenses().total, 13700);
    assert.equal((await ctx.post({ prompt: "add INR 200 food" })).status, 200);
    assert.equal(ctx.store.getTotalExpenses().total, 13700);
  } finally {
    ctx.server.close();
  }
});

test("502 when the model fails, without leaking details", async () => {
  const ctx = await start(new ScriptedChatModel([{ throw: new Error("quota exceeded: internal-detail") }]));
  try {
    const res = await ctx.post({ prompt: "How much have I spent?" });
    assert.equal(res.status, 502);
    assert.doesNotMatch(JSON.stringify(res.body), /internal-detail/);
  } finally {
    ctx.server.close();
  }
});

test("502 when the final answer is empty", async () => {
  const ctx = await start(new ScriptedChatModel([{ text: "" }]));
  try {
    assert.equal((await ctx.post({ prompt: "spent?" })).status, 502);
  } finally {
    ctx.server.close();
  }
});
