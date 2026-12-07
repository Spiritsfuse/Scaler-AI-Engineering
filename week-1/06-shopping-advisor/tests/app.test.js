import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { tool } from "langchain";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { createShoppingAgent } from "../src/agent/shoppingAgent.js";
import { ScriptedChatModel, silentLogger } from "./helpers/scriptedModel.js";

const searchTool = tool(async () => JSON.stringify({ results: [] }), {
  name: "tavily_search",
  description: "Search the web",
  schema: z.object({ query: z.string() }),
});

async function start(model) {
  const agent = createShoppingAgent({ model, searchTool, logger: silentLogger });
  const server = await new Promise((resolve) => {
    const s = createApp({ agent, logger: silentLogger }).listen(0, () => resolve(s));
  });
  const url = `http://127.0.0.1:${server.address().port}/shopping/chat`;
  const post = async (body, raw = false) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { server, post };
}

describe("POST /shopping/chat with a fake model", () => {
  let ctx;
  let model;
  before(async () => {
    model = new ScriptedChatModel([
      { toolCalls: [{ name: "filter_products", args: { category: "laptop", maxPrice: 60000, minRamGB: 16 } }] },
      { text: "The ASUS Vivobook (store price INR 55,000, 16GB) is in stock. The Dell Inspiron also fits but is out of stock." },
    ]);
    ctx = await start(model);
  });
  after(() => ctx.server.close());

  test("200 with only the response field", async () => {
    const { status, body } = await ctx.post({ prompt: "  16GB laptop within 60000?  " });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ["response"]);
    assert.match(body.response, /ASUS Vivobook/);
  });

  for (const [name, body] of [
    ["missing prompt", {}],
    ["blank prompt", { prompt: "   " }],
    ["non-string prompt", { prompt: ["a"] }],
    ["prompt over 1000 characters", { prompt: "a".repeat(1001) }],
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

test("502 when the model fails, without leaking details", async () => {
  const ctx = await start(new ScriptedChatModel([{ throw: new Error("quota exceeded: internal-detail") }]));
  try {
    const res = await ctx.post({ prompt: "Price of MacBook Air?" });
    assert.equal(res.status, 502);
    assert.doesNotMatch(JSON.stringify(res.body), /internal-detail/);
  } finally {
    ctx.server.close();
  }
});

test("502 when the final answer is empty", async () => {
  const ctx = await start(new ScriptedChatModel([{ text: "" }]));
  try {
    assert.equal((await ctx.post({ prompt: "price?" })).status, 502);
  } finally {
    ctx.server.close();
  }
});

test("search failure still returns 200 with the failure note", async () => {
  const failing = tool(async () => JSON.stringify({ error: "down" }), {
    name: "tavily_search", description: "s", schema: z.object({ query: z.string() }),
  });
  const model = new ScriptedChatModel([
    { toolCalls: [{ name: "tavily_search", args: { query: "x" } }] },
    { text: "Store price INR 55,000." },
  ]);
  const agent = createShoppingAgent({ model, searchTool: failing, logger: silentLogger });
  const server = await new Promise((r) => { const s = createApp({ agent, logger: silentLogger }).listen(0, () => r(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/shopping/chat`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "compare online" }),
    });
    assert.equal(res.status, 200);
    assert.match((await res.json()).response, /external price search failed/);
  } finally {
    server.close();
  }
});
