import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Conversation } from "../src/models/Conversation.js";
import { Message } from "../src/models/Message.js";
import { fetchHistory, inspectHistory } from "../src/services/history.js";
import { buildTurnMessages, recordTurn, makeTitle } from "../src/services/conversationStore.js";
import { connectTestDatabase, dropTestDatabase } from "./helpers.js";

before(connectTestDatabase);
after(dropTestDatabase);
beforeEach(() => Promise.all([Conversation.deleteMany({}), Message.deleteMany({})]));

describe("history ordering", () => {
  test("equal createdAt: _id is the tie-breaker (inserted out of order on purpose)", async () => {
    const same = new Date("2026-01-01T00:00:00.000Z");
    const ids = ["000000000000000000000001", "000000000000000000000002", "000000000000000000000003"];
    const rows = [
      { _id: ids[2], role: "user", content: "third" },
      { _id: ids[0], role: "user", content: "first" },
      { _id: ids[1], role: "assistant", content: "second" },
    ];
    await Message.insertMany(rows.map((r) => ({ ...r, conversationId: "tie", createdAt: same, updatedAt: same })));
    assert.deepEqual((await fetchHistory("tie")).map((m) => m.content), ["first", "second", "third"]);
  });

  test("fetchHistory returns plain role/content objects for the requested conversation only", async () => {
    await recordTurn("a", "qa", "aa");
    await recordTurn("b", "qb", "ab");
    assert.deepEqual(await fetchHistory("a"), [
      { role: "user", content: "qa" },
      { role: "assistant", content: "aa" },
    ]);
    assert.deepEqual(await fetchHistory("nobody"), []);
  });

  test("a turn's assistant message sorts after its user message even when the clock does not advance", () => {
    const now = new Date();
    const [user, assistant] = buildTurnMessages("c", "q", "a", now);
    assert.ok(user._id.toString() < assistant._id.toString());
    assert.ok(user.createdAt <= assistant.createdAt);
  });
});

describe("history helper", () => {
  test("inspectHistory shows raw documents, entries and the model messages", async () => {
    await recordTurn("demo", "Hello", "Hi there");
    const view = await inspectHistory("demo", "Next question");
    assert.equal(view.rawDocuments.length, 2);
    assert.ok("_id" in view.rawDocuments[0] && "createdAt" in view.rawDocuments[0]);
    assert.deepEqual(view.entries[0], { role: "user", content: "Hello" });
    assert.deepEqual(view.modelMessages.map((m) => m.type), ["system", "human", "ai", "human"]);
    assert.equal(view.modelMessages.at(-1).content, "Next question");
  });
});

describe("store helpers", () => {
  test("makeTitle truncates to 100 characters", () => {
    assert.equal(makeTitle("y".repeat(120)).length, 100);
    assert.equal(makeTitle("short"), "short");
  });

  test("metadata upsert keeps the original title and createdAt", async () => {
    await recordTurn("t", "original title", "a1", new Date("2026-01-01T00:00:00Z"));
    await recordTurn("t", "different later prompt", "a2", new Date("2026-01-02T00:00:00Z"));
    const conv = await Conversation.findById("t").lean();
    assert.equal(conv.title, "original title");
    assert.equal(conv.createdAt.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(conv.updatedAt.toISOString(), "2026-01-02T00:00:00.000Z");
  });

  test("mid-write failure: metadata exists, no messages (documented non-atomic behaviour)", async () => {
    const original = Message.insertMany;
    Message.insertMany = async () => {
      throw new Error("simulated write failure");
    };
    try {
      await assert.rejects(recordTurn("half", "q", "a"), /simulated/);
    } finally {
      Message.insertMany = original;
    }
    assert.equal(await Conversation.countDocuments({ _id: "half" }), 1);
    assert.equal(await Message.countDocuments({ conversationId: "half" }), 0);
  });
});
