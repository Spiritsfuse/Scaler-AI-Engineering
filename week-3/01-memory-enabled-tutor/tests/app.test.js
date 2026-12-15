import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { createApp } from "../src/app.js";
import { createMemoryStage } from "../src/services/memoryStage.js";
import { resetArrayHistory } from "../src/services/arrayHistory.js";
import { SYSTEM_PROMPT } from "../src/prompts/tutorPrompt.js";

/** Fake model: records a deep copy of every messages array it receives. */
async function startServer({ behaviour = async () => new AIMessage("fake answer"), mode = "map" } = {}) {
  resetArrayHistory();
  const calls = [];
  const model = {
    async invoke(messages) {
      calls.push(JSON.parse(JSON.stringify(messages)));
      return behaviour(messages, calls.length);
    },
  };
  const logs = [];
  const logger = { info: (m) => logs.push(m), error: (m) => logs.push(m), warn() {} };
  const memory = createMemoryStage(mode);
  const server = await new Promise((resolve) => {
    const s = createApp({ model, memory, logger }).listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, path, body, raw = false) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text === "" ? "" : JSON.parse(text) };
  };
  const chat = (conversationId, prompt) => request("POST", "/api/tutor/chat", { conversationId, prompt });
  return { server, calls, logs, chat, request, clear: (id) => request("DELETE", `/api/tutor/conversations/${id}`) };
}

describe("validation (the model is never called)", () => {
  let ctx;
  before(async () => (ctx = await startServer()));
  after(() => ctx.server.close());

  const bad = [
    ["missing conversationId", { prompt: "hi" }, "conversationId"],
    ["empty conversationId", { conversationId: "", prompt: "hi" }, "conversationId"],
    ["numeric conversationId", { conversationId: 5, prompt: "hi" }, "conversationId"],
    ["id with a space", { conversationId: "chat 1", prompt: "hi" }, "conversationId"],
    ["id with a slash", { conversationId: "../etc", prompt: "hi" }, "conversationId"],
    ["id with unicode letters", { conversationId: "chät", prompt: "hi" }, "conversationId"],
    ["id longer than 100", { conversationId: "a".repeat(101), prompt: "hi" }, "conversationId"],
    ["missing prompt", { conversationId: "c1" }, "prompt"],
    ["empty prompt", { conversationId: "c1", prompt: "" }, "prompt"],
    ["whitespace-only prompt", { conversationId: "c1", prompt: "  \n\t " }, "prompt"],
    ["non-string prompt", { conversationId: "c1", prompt: ["x"] }, "prompt"],
    ["prompt over 4000", { conversationId: "c1", prompt: "x".repeat(4001) }, "prompt"],
    ["array body", [], "body"],
  ];
  for (const [name, body, field] of bad) {
    test(`400: ${name}`, async () => {
      const before = ctx.calls.length;
      const res = await ctx.request("POST", "/api/tutor/chat", body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error, "Invalid request");
      assert.ok(res.body.details.some((d) => d.field === field), JSON.stringify(res.body));
      assert.equal(ctx.calls.length, before);
    });
  }

  test("400 on malformed JSON, 413 on oversized body, 404 on unknown route", async () => {
    assert.equal((await ctx.request("POST", "/api/tutor/chat", "{not json", true)).status, 400);
    assert.equal((await ctx.chat("c1", "x".repeat(60_000))).status, 413);
    assert.equal((await ctx.request("GET", "/api/nope")).status, 404);
    assert.equal(ctx.calls.length, 0);
  });

  test("ids at the limits are accepted: 1 char and 100 chars with - and _", async () => {
    assert.equal((await ctx.chat("a", "hi")).status, 200);
    assert.equal((await ctx.chat("A-b_9".padEnd(100, "z"), "hi")).status, 200);
  });

  test("DELETE with an invalid id is 400", async () => {
    assert.equal((await ctx.clear("bad%20id")).status, 400);
  });

  test("GET /health", async () => {
    assert.deepEqual((await ctx.request("GET", "/health")).body, { status: "ok" });
  });
});

describe("map mode: message assembly", () => {
  test("first turn: system + current prompt only; response shape is exactly { conversationId, response }", async () => {
    const ctx = await startServer();
    const res = await ctx.chat("chat-1", "  Explain closures  ");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { conversationId: "chat-1", response: "fake answer" });
    assert.deepEqual(ctx.calls[0], [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: "Explain closures" },
    ]);
    ctx.server.close();
  });

  test("order is system, history (user/assistant roles), current prompt; current prompt appears exactly once", async () => {
    let n = 0;
    const ctx = await startServer({ behaviour: async () => new AIMessage(`answer ${++n}`) });
    await ctx.chat("chat-1", "first question");
    await ctx.chat("chat-1", "second question");
    await ctx.chat("chat-1", "third question");
    assert.deepEqual(ctx.calls[2], [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: "first question" },
      { role: "assistant", content: "answer 1" },
      { role: "user", content: "second question" },
      { role: "assistant", content: "answer 2" },
      { role: "user", content: "third question" },
    ]);
    const occurrences = ctx.calls[2].filter((m) => m.content === "third question").length;
    assert.equal(occurrences, 1);
    assert.equal(ctx.calls[2].filter((m) => m.role === "system").length, 1);
    ctx.server.close();
  });

  test("messages are plain role/content objects only", async () => {
    const ctx = await startServer();
    await ctx.chat("c", "one");
    await ctx.chat("c", "two");
    for (const m of ctx.calls[1]) assert.deepEqual(Object.keys(m).sort(), ["content", "role"]);
    ctx.server.close();
  });

  test("the model may mutate the array it receives without corrupting stored history (copy semantics)", async () => {
    const ctx = await startServer({
      behaviour: async (messages) => {
        messages.length = 0; // hostile/buggy model wrapper
        return new AIMessage("ok");
      },
    });
    await ctx.chat("c", "one");
    await ctx.chat("c", "two");
    assert.equal(ctx.calls[1].length, 4); // system + user + assistant + current prompt
    ctx.server.close();
  });

  test("array content with a thought part: only the text part is stored and returned", async () => {
    const ctx = await startServer({
      behaviour: async () =>
        new AIMessage({
          content: [
            { type: "text", text: "secret reasoning", thought: true },
            { type: "text", text: "visible answer" },
          ],
        }),
    });
    assert.equal((await ctx.chat("c", "q")).body.response, "visible answer");
    await ctx.chat("c", "q2");
    assert.equal(ctx.calls[1][2].content, "visible answer");
    ctx.server.close();
  });
});

describe("map mode: isolation and clear", () => {
  test("two conversations never see each other's messages", async () => {
    const ctx = await startServer();
    await ctx.chat("chat-a", "My preferred language is JavaScript");
    await ctx.chat("chat-b", "My preferred language is Python");
    await ctx.chat("chat-a", "Which language?");
    const asSeenByA = JSON.stringify(ctx.calls[2]);
    assert.match(asSeenByA, /JavaScript/);
    assert.doesNotMatch(asSeenByA, /Python/);
    ctx.server.close();
  });

  test("clear A: A starts empty again, B keeps its history; unknown id is 204 too", async () => {
    const ctx = await startServer();
    await ctx.chat("chat-a", "a1");
    await ctx.chat("chat-b", "b1");
    const del = await ctx.clear("chat-a");
    assert.deepEqual(del, { status: 204, body: "" });
    assert.equal((await ctx.clear("never-existed")).status, 204);

    await ctx.chat("chat-a", "a2");
    assert.equal(ctx.calls[2].length, 2); // system + a2 only
    await ctx.chat("chat-b", "b2");
    assert.equal(ctx.calls[3].length, 4); // system + b1 + answer + b2
    assert.equal(ctx.calls[3][1].content, "b1");
    ctx.server.close();
  });

  test("a fresh app (restart) starts with no history", async () => {
    const first = await startServer();
    await first.chat("c", "remember me");
    first.server.close();
    const second = await startServer();
    await second.chat("c", "do you remember?");
    assert.equal(second.calls[0].length, 2);
    second.server.close();
  });
});

describe("failure handling: history stays unchanged", () => {
  test("provider throws: 502, no upstream text leaked, next turn has no phantom messages", async () => {
    const ctx = await startServer({
      behaviour: async (_m, call) => {
        if (call === 2) throw new Error("upstream blew up: key=not-a-real-key\nstack...");
        return new AIMessage(`answer ${call}`);
      },
    });
    await ctx.chat("c", "turn one");
    const failed = await ctx.chat("c", "turn two (fails)");
    assert.equal(failed.status, 502);
    assert.doesNotMatch(JSON.stringify(failed.body), /blew up|not-a-real-key|stack/);
    assert.match(ctx.logs.join("\n"), /502 upstream failure: upstream blew up/);
    assert.doesNotMatch(ctx.logs.join("\n"), /stack\.\.\./); // first line only

    await ctx.chat("c", "turn three");
    assert.deepEqual(
      ctx.calls[2].map((m) => m.content),
      [SYSTEM_PROMPT, "turn one", "answer 1", "turn three"]
    );
    ctx.server.close();
  });

  for (const [name, empty] of [
    ["empty string", ""],
    ["whitespace", "  \n "],
    ["only thought parts", [{ type: "text", text: "hmm", thought: true }]],
  ]) {
    test(`empty answer (${name}): 502 and nothing stored`, async () => {
      const ctx = await startServer({ behaviour: async (_m, call) => new AIMessage(call === 1 ? { content: empty } : "fine") });
      const res = await ctx.chat("c", "q1");
      assert.equal(res.status, 502);
      assert.match(res.body.error, /empty answer/);
      await ctx.chat("c", "q2");
      assert.equal(ctx.calls[1].length, 2); // system + q2 only
      ctx.server.close();
    });
  }
});

describe("teaching stages through the real route", () => {
  test("stateless: follow-up has no context", async () => {
    const ctx = await startServer({ mode: "stateless" });
    await ctx.chat("a", "Explain closures");
    await ctx.chat("a", "Explain the previous example again");
    assert.equal(ctx.calls[1].length, 2);
    ctx.server.close();
  });

  test("array: chat B's messages reach chat A (the leak), and clear wipes everyone", async () => {
    const ctx = await startServer({ mode: "array" });
    await ctx.chat("chat-a", "My preferred language is JavaScript");
    await ctx.chat("chat-b", "My preferred language is Python");
    await ctx.chat("chat-a", "Which language?");
    const asSeenByA = JSON.stringify(ctx.calls[2]);
    assert.match(asSeenByA, /Python/);
    assert.match(asSeenByA, /JavaScript/);
    await ctx.clear("chat-a");
    await ctx.chat("chat-b", "again");
    assert.equal(ctx.calls[3].length, 2);
    ctx.server.close();
  });
});
