import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { createApp } from "../src/app.js";
import { createConversationStore } from "../src/conversationStore.js";
import { SYSTEM_PROMPT } from "../src/prompt.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

/** Starts the real Express app on a random port with a fake model; records a snapshot of every invoke(). */
async function startServer(behaviour = async () => new AIMessage("fake answer")) {
  const calls = [];
  const model = {
    async invoke(messages) {
      calls.push(messages.map((m) => ({ type: m.getType(), content: String(m.content) })));
      return behaviour(messages, calls.length);
    },
  };
  const store = createConversationStore();
  const app = createApp({ model, store, logger: { info() {}, error() {}, warn() {} } });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = async (method, path, body, raw = false) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : "" };
  };
  const chat = (conversationId, prompt) => send("POST", "/api/tutor/chat", { conversationId, prompt });
  return { server, chat, send, calls, store };
}

describe("validation (model never called)", () => {
  let ctx;
  before(async () => {
    ctx = await startServer();
  });
  after(() => ctx.server.close());

  const bad = [
    ["missing conversationId", { prompt: "hi" }],
    ["empty conversationId", { conversationId: "", prompt: "hi" }],
    ["id with a space", { conversationId: "bad id", prompt: "hi" }],
    ["id with a slash", { conversationId: "a/b", prompt: "hi" }],
    ["id 101 chars", { conversationId: "a".repeat(101), prompt: "hi" }],
    ["numeric id", { conversationId: 12, prompt: "hi" }],
    ["missing prompt", { conversationId: A }],
    ["empty prompt", { conversationId: A, prompt: "" }],
    ["whitespace prompt", { conversationId: A, prompt: "   \n " }],
    ["non-string prompt", { conversationId: A, prompt: 5 }],
    ["prompt too long", { conversationId: A, prompt: "x".repeat(4001) }],
  ];
  for (const [name, body] of bad) {
    test(`400: ${name}`, async () => {
      const r = await ctx.send("POST", "/api/tutor/chat", body);
      assert.equal(r.status, 400);
      assert.equal(r.body.error, "Invalid request");
      assert.ok(r.body.details.length > 0);
    });
  }

  test("400: malformed JSON, array body", async () => {
    assert.equal((await ctx.send("POST", "/api/tutor/chat", "{oops", true)).status, 400);
    assert.equal((await ctx.send("POST", "/api/tutor/chat", [])).status, 400);
  });

  test("accepts a 100 char id and a UUID", async () => {
    assert.equal((await ctx.chat("a".repeat(100), "hi")).status, 200);
    assert.equal((await ctx.chat(A, "hi")).status, 200);
  });

  test("model was never called for rejected requests", async () => {
    const before = ctx.calls.length;
    await ctx.chat("bad id", "hi");
    await ctx.chat(A, "  ");
    assert.equal(ctx.calls.length, before);
  });

  test("413 for oversized bodies and 404 JSON for unknown routes", async () => {
    assert.equal((await ctx.chat(A, "x".repeat(60_000))).status, 413);
    const r = await ctx.send("GET", "/nope");
    assert.equal(r.status, 404);
    assert.equal(r.body.error, "Route not found");
  });
});

describe("memory and isolation", () => {
  let ctx;
  before(async () => {
    ctx = await startServer(async (_m, n) => new AIMessage(`answer ${n}`));
  });
  after(() => ctx.server.close());

  test("200 returns the same conversationId and the answer", async () => {
    const r = await ctx.chat(A, "first question");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { conversationId: A, response: "answer 1" });
  });

  test("first call: system + current prompt only", () => {
    assert.deepEqual(ctx.calls[0], [
      { type: "system", content: SYSTEM_PROMPT },
      { type: "human", content: "first question" },
    ]);
  });

  test("second call: system, history in order, current prompt exactly once", async () => {
    await ctx.chat(A, "second question");
    assert.deepEqual(ctx.calls[1], [
      { type: "system", content: SYSTEM_PROMPT },
      { type: "human", content: "first question" },
      { type: "ai", content: "answer 1" },
      { type: "human", content: "second question" },
    ]);
    assert.equal(ctx.calls[1].filter((m) => m.content === "second question").length, 1);
  });

  test("another conversation receives none of A's history", async () => {
    await ctx.chat(B, "what did I ask before?");
    const sent = ctx.calls[2];
    assert.equal(sent.length, 2);
    assert.ok(!JSON.stringify(sent).includes("first question"));
  });

  test("system prompt is never stored in history", () => {
    assert.ok(ctx.store.get(A).every((m) => m.role === "user" || m.role === "assistant"));
    assert.equal(ctx.store.get(A).length, 4);
  });

  test("DELETE forgets one conversation (204) and leaves the others", async () => {
    const r = await ctx.send("DELETE", `/api/tutor/conversations/${A}`);
    assert.equal(r.status, 204);
    assert.equal(ctx.store.get(A).length, 0);
    assert.equal(ctx.store.get(B).length, 2);
    await ctx.chat(A, "after delete");
    assert.equal(ctx.calls.at(-1).length, 2, "deleted conversation starts from scratch");
  });

  test("DELETE is idempotent, and rejects an invalid id with 400", async () => {
    assert.equal((await ctx.send("DELETE", "/api/tutor/conversations/never-existed")).status, 204);
    assert.equal((await ctx.send("DELETE", `/api/tutor/conversations/${"a".repeat(101)}`)).status, 400);
    assert.equal((await ctx.send("DELETE", "/api/tutor/conversations/bad%20id")).status, 400);
  });
});

describe("failure handling", () => {
  test("model throws: 502, no upstream text leaked, history unchanged", async () => {
    let fail = false;
    const ctx = await startServer(async () => {
      if (fail) throw new Error("UPSTREAM SECRET DETAIL\nstack...");
      return new AIMessage("ok");
    });
    try {
      await ctx.chat(A, "one");
      fail = true;
      const r = await ctx.chat(A, "two");
      assert.equal(r.status, 502);
      assert.ok(!JSON.stringify(r.body).includes("SECRET"));
      assert.deepEqual(ctx.store.get(A), [
        { role: "user", content: "one" },
        { role: "assistant", content: "ok" },
      ]);
      fail = false;
      await ctx.chat(A, "three");
      assert.ok(!JSON.stringify(ctx.calls.at(-1)).includes("two"), "failed prompt must not reappear in later history");
    } finally {
      ctx.server.close();
    }
  });

  test("empty or whitespace model output: 502 and nothing stored", async () => {
    for (const reply of ["", "   \n", [{ type: "text", text: "hidden", thought: true }]]) {
      const ctx = await startServer(async () => new AIMessage({ content: reply }));
      const r = await ctx.chat(B, "hello");
      assert.equal(r.status, 502);
      assert.equal(ctx.store.get(B).length, 0);
      ctx.server.close();
    }
  });

  test("array content: thought parts are skipped, text parts joined", async () => {
    const ctx = await startServer(
      async () =>
        new AIMessage({
          content: [
            { type: "text", text: "private reasoning", thought: true },
            { type: "text", text: "Visible " },
            { type: "text", text: "answer" },
          ],
        })
    );
    const r = await ctx.chat(A, "q");
    assert.equal(r.body.response, "Visible answer");
    ctx.server.close();
  });
});

describe("conversationStore", () => {
  test("get returns a copy: mutating it does not change stored history", () => {
    const store = createConversationStore();
    store.appendTurn(A, "q", "a");
    const copy = store.get(A);
    copy.push({ role: "user", content: "tamper" });
    copy[0].content = "changed";
    assert.deepEqual(store.get(A), [
      { role: "user", content: "q" },
      { role: "assistant", content: "a" },
    ]);
  });

  test("unknown id gives an empty history; delete reports whether something was removed", () => {
    const store = createConversationStore();
    assert.deepEqual(store.get("nope"), []);
    store.appendTurn(A, "q", "a");
    assert.equal(store.delete(A), true);
    assert.equal(store.delete(A), false);
    assert.equal(store.size(), 0);
  });
});
