import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { AIMessage } from "@langchain/core/messages";
import { Conversation } from "../src/models/Conversation.js";
import { Message } from "../src/models/Message.js";
import { TUTOR_SYSTEM_PROMPT } from "../src/prompts/tutor.js";
import { connectTestDatabase, dropTestDatabase, startServer, seen } from "./helpers.js";

before(connectTestDatabase);
after(dropTestDatabase);

const clean = () => Promise.all([Conversation.deleteMany({}), Message.deleteMany({})]);

describe("chat: persistence", () => {
  let ctx;
  before(async () => {
    ctx = await startServer(async (_m, n) => new AIMessage(`answer ${n}`));
  });
  after(() => ctx.close());
  beforeEach(async () => {
    await clean();
    ctx.calls.length = 0;
  });

  test("fresh id: 200, one conversation and two messages (user first)", async () => {
    const res = await ctx.chat({ conversationId: "chat-1", prompt: "  I like JavaScript  " });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { conversationId: "chat-1", response: "answer 1" });
    assert.equal(await Conversation.countDocuments(), 1);
    const messages = await Message.find().sort({ createdAt: 1, _id: 1 }).lean();
    assert.deepEqual(messages.map((m) => [m.role, m.content, m.conversationId]), [
      ["user", "I like JavaScript", "chat-1"],
      ["assistant", "answer 1", "chat-1"],
    ]);
  });

  test("second turn on the same id: four messages, same metadata, title unchanged, updatedAt moves", async () => {
    await ctx.chat({ conversationId: "chat-1", prompt: "First prompt" });
    const first = await Conversation.findById("chat-1").lean();
    await new Promise((r) => setTimeout(r, 15));
    await ctx.chat({ conversationId: "chat-1", prompt: "Second prompt" });
    const second = await Conversation.findById("chat-1").lean();
    assert.equal(await Conversation.countDocuments(), 1);
    assert.equal(await Message.countDocuments({ conversationId: "chat-1" }), 4);
    assert.equal(second.title, "First prompt");
    assert.deepEqual(second.createdAt, first.createdAt);
    assert.ok(second.updatedAt > first.updatedAt);
  });

  test("title is the first prompt truncated to 100 characters", async () => {
    await ctx.chat({ conversationId: "long", prompt: "x".repeat(250) });
    assert.equal((await Conversation.findById("long").lean()).title, "x".repeat(100));
  });

  test("stored history reaches the model: system, history oldest first, current prompt once", async () => {
    await ctx.chat({ conversationId: "chat-1", prompt: "My preferred language is JavaScript" });
    await ctx.chat({ conversationId: "chat-1", prompt: "Which language do I prefer?" });
    assert.deepEqual(seen(ctx.calls[1]), [
      { type: "system", content: TUTOR_SYSTEM_PROMPT },
      { type: "human", content: "My preferred language is JavaScript" },
      { type: "ai", content: "answer 1" },
      { type: "human", content: "Which language do I prefer?" },
    ]);
    const occurrences = seen(ctx.calls[1]).filter((m) => m.content === "Which language do I prefer?");
    assert.equal(occurrences.length, 1);
  });

  test("first call has no history: only system + current prompt", async () => {
    await ctx.chat({ conversationId: "fresh", prompt: "Hello" });
    assert.deepEqual(seen(ctx.calls[0]).map((m) => m.type), ["system", "human"]);
  });

  test("a different id gets none of the first conversation's messages", async () => {
    await ctx.chat({ conversationId: "A", prompt: "My preferred language is JavaScript" });
    await ctx.chat({ conversationId: "B", prompt: "My preferred language is Python" });
    const forB = seen(ctx.calls[1]).map((m) => m.content).join("\n");
    assert.ok(!forB.includes("JavaScript"));
    assert.ok(!forB.includes("answer 1"));
  });

  test("a new app instance over the same database still sees the history (restart)", async () => {
    await ctx.chat({ conversationId: "chat-1", prompt: "I live in the database" });
    const restarted = await startServer();
    try {
      await restarted.chat({ conversationId: "chat-1", prompt: "What did I say?" });
      assert.equal(seen(restarted.calls[0])[1].content, "I live in the database");
    } finally {
      await restarted.close();
    }
  });
});

describe("chat: validation and failures", () => {
  let ctx;
  before(async () => {
    ctx = await startServer();
  });
  after(() => ctx.close());
  beforeEach(clean);

  const bad = [
    ["missing id", { prompt: "hi" }, "conversationId"],
    ["empty id", { conversationId: "", prompt: "hi" }, "conversationId"],
    ["id with a space", { conversationId: "a b", prompt: "hi" }, "conversationId"],
    ["id with a dot", { conversationId: "a.b", prompt: "hi" }, "conversationId"],
    ["id of 101 characters", { conversationId: "a".repeat(101), prompt: "hi" }, "conversationId"],
    ["non-string id", { conversationId: 5, prompt: "hi" }, "conversationId"],
    ["missing prompt", { conversationId: "a" }, "prompt"],
    ["empty prompt", { conversationId: "a", prompt: "" }, "prompt"],
    ["whitespace prompt", { conversationId: "a", prompt: "   " }, "prompt"],
    ["non-string prompt", { conversationId: "a", prompt: 7 }, "prompt"],
    ["oversized prompt", { conversationId: "a", prompt: "x".repeat(4001) }, "prompt"],
  ];
  for (const [name, body, field] of bad) {
    test(`400 for ${name}; model not called, nothing stored`, async () => {
      const res = await ctx.chat(body);
      assert.equal(res.status, 400);
      assert.equal(res.body.error, "Invalid request");
      assert.ok(res.body.details.some((d) => d.field === field));
      assert.equal(ctx.calls.length, 0);
      assert.equal(await Message.countDocuments(), 0);
    });
  }

  test("a 100-character id is accepted", async () => {
    assert.equal((await ctx.chat({ conversationId: "a".repeat(100), prompt: "hi" })).status, 200);
  });

  test("malformed JSON is 400 and unknown route is 404", async () => {
    assert.equal((await ctx.chat("{bad", true)).status, 400);
    assert.equal((await ctx.get("/nope")).status, 404);
  });

  test("oversized body is 413", async () => {
    assert.equal((await ctx.chat({ conversationId: "a", prompt: "x".repeat(60000) })).status, 413);
  });

  test("provider failure: 502, no leak, nothing written (also not for earlier turns)", async () => {
    const failing = await startServer(async () => {
      throw new Error("429 quota exceeded for key not-a-real-key");
    });
    try {
      await clean();
      const res = await failing.chat({ conversationId: "chat-1", prompt: "hello" });
      assert.equal(res.status, 502);
      assert.ok(!JSON.stringify(res.body).includes("quota"));
      assert.ok(!JSON.stringify(res.body).includes("not-a-real-key"));
      assert.equal(await Conversation.countDocuments(), 0);
      assert.equal(await Message.countDocuments(), 0);
    } finally {
      await failing.close();
    }
  });

  test("provider failure on a later turn leaves the stored pairs unchanged", async () => {
    await ctx.chat({ conversationId: "chat-1", prompt: "ok turn" });
    const before = await Conversation.findById("chat-1").lean();
    const failing = await startServer(async () => {
      throw new Error("boom");
    });
    try {
      assert.equal((await failing.chat({ conversationId: "chat-1", prompt: "fails" })).status, 502);
    } finally {
      await failing.close();
    }
    assert.equal(await Message.countDocuments(), 2);
    assert.deepEqual((await Conversation.findById("chat-1").lean()).updatedAt, before.updatedAt);
  });

  test("empty answers (blank string, thought-only parts) are 502 and write nothing", async () => {
    for (const reply of [new AIMessage("   "), new AIMessage({ content: [{ type: "text", text: "secret thoughts", thought: true }] })]) {
      const empty = await startServer(async () => reply);
      try {
        assert.equal((await empty.chat({ conversationId: "e", prompt: "hello" })).status, 502);
      } finally {
        await empty.close();
      }
    }
    assert.equal(await Message.countDocuments(), 0);
    assert.equal(await Conversation.countDocuments(), 0);
  });

  test("array content: thought parts are skipped when storing the answer", async () => {
    const multi = await startServer(async () =>
      new AIMessage({ content: [{ type: "text", text: "hidden", thought: true }, { type: "text", text: "visible" }] })
    );
    try {
      assert.equal((await multi.chat({ conversationId: "m", prompt: "hi" })).body.response, "visible");
    } finally {
      await multi.close();
    }
  });
});

describe("history endpoints", () => {
  let ctx;
  before(async () => {
    ctx = await startServer(async (_m, n) => new AIMessage(`answer ${n}`));
  });
  after(() => ctx.close());
  beforeEach(async () => {
    await clean();
    ctx.calls.length = 0;
  });

  test("GET /api/conversations: latest updated first, only id/title/updatedAt, no model call", async () => {
    await ctx.chat({ conversationId: "old", prompt: "Old topic" });
    await new Promise((r) => setTimeout(r, 10));
    await ctx.chat({ conversationId: "new", prompt: "New topic" });
    await new Promise((r) => setTimeout(r, 10));
    await ctx.chat({ conversationId: "old", prompt: "Back to old" });
    const before = ctx.calls.length;
    const res = await ctx.get("/api/conversations");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((c) => [c.id, c.title]), [["old", "Old topic"], ["new", "New topic"]]);
    assert.deepEqual(Object.keys(res.body[0]).sort(), ["id", "title", "updatedAt"]);
    assert.equal(ctx.calls.length, before);
  });

  test("GET /api/conversations is an empty array when nothing is stored", async () => {
    assert.deepEqual((await ctx.get("/api/conversations")).body, []);
  });

  test("GET messages: chronological role/content only, no model call", async () => {
    await ctx.chat({ conversationId: "c", prompt: "q1" });
    await ctx.chat({ conversationId: "c", prompt: "q2" });
    const before = ctx.calls.length;
    const res = await ctx.get("/api/conversations/c/messages");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      conversationId: "c",
      messages: [
        { role: "user", content: "q1" },
        { role: "assistant", content: "answer 1" },
        { role: "user", content: "q2" },
        { role: "assistant", content: "answer 2" },
      ],
    });
    assert.equal(ctx.calls.length, before);
  });

  test("GET messages: 404 for an unknown conversation, 400 for a bad id", async () => {
    assert.equal((await ctx.get("/api/conversations/never-used/messages")).status, 404);
    const bad = await ctx.get(`/api/conversations/${"a".repeat(101)}/messages`);
    assert.equal(bad.status, 400);
    assert.equal((await ctx.get("/api/conversations/bad.id/messages")).status, 400);
  });

  test("a conversation whose messages were never written reads as 200 with an empty list", async () => {
    await Conversation.create({ _id: "meta-only", title: "t", createdAt: new Date(), updatedAt: new Date() });
    const res = await ctx.get("/api/conversations/meta-only/messages");
    assert.deepEqual(res.body, { conversationId: "meta-only", messages: [] });
  });
});

describe("schema", () => {
  test("compound index {conversationId, createdAt, _id} exists on messages", async () => {
    const indexes = await Message.collection.indexes();
    assert.ok(indexes.some((i) => JSON.stringify(i.key) === JSON.stringify({ conversationId: 1, createdAt: 1, _id: 1 })));
  });

  test("conversation _id is the string id", async () => {
    await clean();
    const ctx = await startServer();
    try {
      await ctx.chat({ conversationId: "string-id", prompt: "hi" });
      assert.equal(typeof (await Conversation.findOne().lean())._id, "string");
    } finally {
      await ctx.close();
    }
  });
});
