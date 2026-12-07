import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createHelpdeskAgent } from "../src/agent/helpdeskAgent.js";
import { ScriptedChatModel, silentLogger } from "./helpers/scriptedModel.js";

async function start(agent) {
  const server = await new Promise((resolve) => {
    const s = createApp({ agent, logger: silentLogger }).listen(0, () => resolve(s));
  });
  const url = `http://127.0.0.1:${server.address().port}/helpdesk/chat`;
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

describe("POST /helpdesk/chat with a fake model", () => {
  let ctx;
  let model;
  before(async () => {
    model = new ScriptedChatModel([
      { toolCalls: [{ name: "get_university_information", args: { topic: "library" } }] },
      { text: "Yes. The library is open from 8 AM to 10 PM, so 9 PM is within opening hours." },
    ]);
    ctx = await start(createHelpdeskAgent({ model, logger: silentLogger }));
  });
  after(() => ctx.server.close());

  test("200 with only the response field", async () => {
    const { status, body } = await ctx.post({ prompt: "Can I enter the library at 9 PM?" });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ["response"]);
    assert.match(body.response, /8 AM to 10 PM/);
  });

  for (const [name, body] of [
    ["missing prompt", {}],
    ["blank prompt", { prompt: "   " }],
    ["non-string prompt", { prompt: ["a"] }],
  ]) {
    test(`400 for ${name} without calling the model`, async () => {
      const before = model.seen.length;
      const res = await ctx.post(body);
      assert.equal(res.status, 400);
      assert.equal(model.seen.length, before);
    });
  }

  test("400 for malformed JSON", async () => {
    assert.equal((await ctx.post("{oops", true)).status, 400);
  });
});

test("502 when the model fails, without leaking details", async () => {
  const model = new ScriptedChatModel([{ throw: new Error("quota exceeded: internal-detail") }]);
  const ctx = await start(createHelpdeskAgent({ model, logger: silentLogger }));
  try {
    const res = await ctx.post({ prompt: "When must I pay fees?" });
    assert.equal(res.status, 502);
    assert.doesNotMatch(JSON.stringify(res.body), /internal-detail/);
  } finally {
    ctx.server.close();
  }
});

test("502 when the final answer is empty", async () => {
  const model = new ScriptedChatModel([{ text: "" }]);
  const ctx = await start(createHelpdeskAgent({ model, logger: silentLogger }));
  try {
    assert.equal((await ctx.post({ prompt: "fees?" })).status, 502);
  } finally {
    ctx.server.close();
  }
});
