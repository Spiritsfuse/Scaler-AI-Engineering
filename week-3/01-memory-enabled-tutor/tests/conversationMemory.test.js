import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createConversationMemory } from "../src/services/conversationMemory.js";
import { createArrayHistory, resetArrayHistory } from "../src/services/arrayHistory.js";
import { createStatelessTutor } from "../src/services/statelessTutor.js";
import { createMemoryStage } from "../src/services/memoryStage.js";

describe("conversationMemory (Map stage)", () => {
  test("unseen id returns an empty history and creates nothing", () => {
    const memory = createConversationMemory();
    assert.deepEqual(memory.history("new-chat"), []);
    assert.equal(memory.has("new-chat"), false);
    assert.equal(memory.size(), 0);
  });

  test("remember appends a user then an assistant message with the right roles", () => {
    const memory = createConversationMemory();
    memory.remember("a", "hi", "hello");
    memory.remember("a", "again", "sure");
    assert.deepEqual(memory.history("a"), [
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
      { role: "user", content: "again" },
      { role: "assistant", content: "sure" },
    ]);
    assert.equal(memory.has("a"), true);
  });

  test("history returns a copy: mutating it does not change the stored history", () => {
    const memory = createConversationMemory();
    memory.remember("a", "hi", "hello");
    const copy = memory.history("a");
    copy.push({ role: "user", content: "injected" });
    copy.length = 0;
    assert.equal(memory.history("a").length, 2);
  });

  test("conversations are isolated and clear removes only one", () => {
    const memory = createConversationMemory();
    memory.remember("a", "js", "ok");
    memory.remember("b", "python", "ok");
    assert.equal(memory.clear("a"), true);
    assert.deepEqual(memory.history("a"), []);
    assert.equal(memory.history("b").length, 2);
    assert.equal(memory.size(), 1);
  });

  test("clearing an unknown id is harmless", () => {
    const memory = createConversationMemory();
    assert.equal(memory.clear("nope"), false);
  });

  test("each memory instance owns its state (nothing is module-level)", () => {
    const one = createConversationMemory();
    const two = createConversationMemory();
    one.remember("a", "x", "y");
    assert.equal(two.has("a"), false);
  });

  test("ids such as __proto__ or constructor are plain keys", () => {
    const memory = createConversationMemory();
    memory.remember("__proto__", "x", "y");
    memory.remember("constructor", "p", "q");
    assert.equal(memory.history("__proto__").length, 2);
    assert.equal(memory.history("constructor")[0].content, "p");
  });
});

describe("stage selection and the teaching stages", () => {
  test("stateless never remembers anything", () => {
    const stage = createStatelessTutor();
    stage.remember("a", "x", "y");
    assert.deepEqual(stage.history("a"), []);
  });

  test("array stage leaks history across ids and is shared by every instance", () => {
    resetArrayHistory();
    const first = createArrayHistory();
    const second = createArrayHistory();
    first.remember("chat-a", "My preferred language is JavaScript", "Noted");
    assert.equal(second.history("chat-b").length, 2); // chat-b sees chat-a's messages
    first.clear("chat-a");
    assert.deepEqual(second.history("chat-b"), []); // clearing wipes everybody's
    resetArrayHistory();
  });

  test("createMemoryStage picks the stage and rejects unknown modes", () => {
    assert.equal(createMemoryStage().name, "map");
    assert.equal(createMemoryStage("stateless").name, "stateless");
    assert.equal(createMemoryStage("array").name, "array");
    assert.throws(() => createMemoryStage("redis"), /Unknown memory mode/);
  });
});
