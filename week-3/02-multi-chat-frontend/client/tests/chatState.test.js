import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIONS,
  DEFAULT_TITLE,
  MAX_TITLE_LENGTH,
  chatReducer,
  createInitialState,
  isBlank,
  selectActiveChat,
  selectChatList,
  titleFromText,
} from "../src/state/chatState.js";

const A = "id-A";
const B = "id-B";
const C = "id-C";
const run = (state, ...actions) => actions.reduce(chatReducer, state);
const newChat = (id) => ({ type: ACTIONS.NEW_CHAT, id });
const select = (id) => ({ type: ACTIONS.SELECT_CHAT, id });
const start = (id, text) => ({ type: ACTIONS.SEND_STARTED, id, text });
const reply = (id, text) => ({ type: ACTIONS.REPLY_RECEIVED, id, text });
const fail = (id, message) => ({ type: ACTIONS.REQUEST_FAILED, id, message });
const remove = (id, replacementId) => ({ type: ACTIONS.CHAT_REMOVED, id, replacementId });

describe("initial state and new chat", () => {
  test("starts with one blank chat that is active", () => {
    const s = createInitialState(A);
    assert.equal(s.activeId, A);
    assert.deepEqual(selectChatList(s), [{ id: A, title: DEFAULT_TITLE, messages: [] }]);
    assert.equal(s.pendingId, null);
  });

  test("New Chat adds a blank chat with its own id and makes it active", () => {
    const s = run(createInitialState(A), start(A, "hello"), reply(A, "hi"), newChat(B));
    assert.equal(s.activeId, B);
    assert.deepEqual(selectActiveChat(s), { id: B, title: DEFAULT_TITLE, messages: [] });
    assert.equal(s.chats[A].messages.length, 2, "A keeps its transcript");
    assert.deepEqual(s.order, [A, B]);
  });

  test("New Chat with an id that already exists is ignored", () => {
    const s = createInitialState(A);
    assert.equal(chatReducer(s, newChat(A)), s);
  });
});

describe("titles", () => {
  test("first message becomes the title; later messages do not change it", () => {
    const s = run(createInitialState(A), start(A, "  What is a closure?  "), reply(A, "x"), start(A, "another"));
    assert.equal(s.chats[A].title, "What is a closure?");
  });

  test("long and multi-line text is collapsed and truncated", () => {
    const t = titleFromText(`line one\n\nline   two ${"z".repeat(100)}`);
    assert.ok(t.length <= MAX_TITLE_LENGTH);
    assert.ok(t.endsWith("..."));
    assert.ok(!t.includes("\n"));
  });

  test("blank text gives the default title", () => {
    assert.equal(titleFromText("   "), DEFAULT_TITLE);
  });
});

describe("sending", () => {
  test("appends the trimmed user message and marks the chat pending", () => {
    const s = run(createInitialState(A), start(A, "  hi  "));
    assert.deepEqual(s.chats[A].messages, [{ role: "user", text: "hi" }]);
    assert.equal(s.pendingId, A);
  });

  test("empty and whitespace input is blocked (same state object returned)", () => {
    const s = createInitialState(A);
    for (const text of ["", "   ", "\n\t", undefined, null, 5]) assert.equal(chatReducer(s, start(A, text)), s);
    assert.equal(isBlank("  "), true);
    assert.equal(isBlank("x"), false);
  });

  test("a second send while one is pending is blocked", () => {
    const s = run(createInitialState(A), start(A, "one"));
    assert.equal(chatReducer(s, start(A, "two")), s);
  });

  test("sending to an unknown chat is ignored", () => {
    const s = createInitialState(A);
    assert.equal(chatReducer(s, start("ghost", "hi")), s);
  });
});

describe("replies are routed by the originating id", () => {
  test("reply lands in the originating chat and clears pending", () => {
    const s = run(createInitialState(A), start(A, "q"), reply(A, "a"));
    assert.deepEqual(s.chats[A].messages, [
      { role: "user", text: "q" },
      { role: "assistant", text: "a" },
    ]);
    assert.equal(s.pendingId, null);
  });

  test("even if the active chat changed meanwhile, the reply goes to the originating chat only", () => {
    // Switching is blocked in the UI; this proves the routing is safe even if a switch slipped through.
    let s = run(createInitialState(A), newChat(B), select(A), start(A, "question for A"));
    s = { ...s, activeId: B };
    s = chatReducer(s, reply(A, "answer for A"));
    assert.deepEqual(s.chats[B].messages, []);
    assert.equal(s.chats[A].messages.at(-1).text, "answer for A");
  });

  test("a reply for a chat that was removed is dropped and pending is cleared", () => {
    let s = run(createInitialState(A), newChat(B), select(A), start(A, "q"));
    s = { ...s, pendingId: A, chats: { [B]: s.chats[B] }, order: [B], activeId: B };
    s = chatReducer(s, reply(A, "late"));
    assert.deepEqual(Object.keys(s.chats), [B]);
    assert.equal(s.pendingId, null);
  });

  test("updates are immutable: earlier state objects never change", () => {
    const s0 = run(createInitialState(A), start(A, "q"));
    const frozen = JSON.stringify(s0);
    const s1 = chatReducer(s0, reply(A, "a"));
    assert.equal(JSON.stringify(s0), frozen);
    assert.notEqual(s1, s0);
    assert.notEqual(s1.chats, s0.chats);
    assert.notEqual(s1.chats[A].messages, s0.chats[A].messages);
  });
});

describe("failures", () => {
  test("failed request adds an error entry, NOT an assistant message, and clears pending", () => {
    const s = run(createInitialState(A), start(A, "q"), fail(A, "The AI service is unavailable"));
    assert.deepEqual(s.chats[A].messages, [
      { role: "user", text: "q" },
      { role: "error", text: "The AI service is unavailable" },
    ]);
    assert.ok(!s.chats[A].messages.some((m) => m.role === "assistant"));
    assert.equal(s.pendingId, null);
  });

  test("the chat can be used again after a failure", () => {
    const s = run(createInitialState(A), start(A, "q"), fail(A, "boom"), start(A, "retry"), reply(A, "ok"));
    assert.equal(s.chats[A].messages.at(-1).role, "assistant");
  });
});

describe("switching", () => {
  test("switching restores each transcript", () => {
    let s = run(createInitialState(A), start(A, "a1"), reply(A, "r1"), newChat(B), start(B, "b1"), reply(B, "rb"));
    s = chatReducer(s, select(A));
    assert.deepEqual(selectActiveChat(s).messages.map((m) => m.text), ["a1", "r1"]);
    s = chatReducer(s, select(B));
    assert.deepEqual(selectActiveChat(s).messages.map((m) => m.text), ["b1", "rb"]);
  });

  test("switching and New Chat are blocked while a request is pending", () => {
    const s = run(createInitialState(A), newChat(B), select(A), start(A, "q"));
    assert.equal(chatReducer(s, select(B)), s);
    assert.equal(chatReducer(s, newChat(C)), s);
  });

  test("selecting an unknown id is ignored", () => {
    const s = createInitialState(A);
    assert.equal(chatReducer(s, select("ghost")), s);
  });
});

describe("removing chats (local only)", () => {
  test("removing a non-active chat keeps the active one", () => {
    const s = run(createInitialState(A), newChat(B), remove(A, "unused"));
    assert.equal(s.activeId, B);
    assert.deepEqual(s.order, [B]);
    assert.equal(s.chats[A], undefined);
  });

  test("removing the active chat activates the previous one", () => {
    const s = run(createInitialState(A), newChat(B), newChat(C), select(C), remove(C, "unused"));
    assert.equal(s.activeId, B);
  });

  test("removing the last remaining chat creates a fresh blank one with the replacement id", () => {
    const s = run(createInitialState(A), start(A, "q"), reply(A, "a"), remove(A, B));
    assert.deepEqual(selectChatList(s), [{ id: B, title: DEFAULT_TITLE, messages: [] }]);
    assert.equal(s.activeId, B);
  });

  test("removal is blocked while a request is pending", () => {
    const s = run(createInitialState(A), start(A, "q"));
    assert.equal(chatReducer(s, remove(A, B)), s);
  });
});

test("unknown actions return the same state", () => {
  const s = createInitialState(A);
  assert.equal(chatReducer(s, { type: "NOPE" }), s);
});
