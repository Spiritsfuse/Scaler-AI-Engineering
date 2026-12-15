import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { contentToText } from "../src/extractText.js";
import { createLlmService } from "../src/services/llm.service.js";
import { hasExactQuestionCount } from "../src/services/questionFormat.js";
import { hasRequiredSections } from "../src/services/feedbackFormat.js";
import { neutraliseTags } from "../src/prompts/sanitize.js";
import { loadConfig } from "../src/config.js";
import { GOOD_FEEDBACK, GOOD_QUESTIONS } from "./helpers.js";

const silent = { info() {}, error() {} };

describe("contentToText", () => {
  test("string, parts array with thought skipped, and junk", () => {
    assert.equal(contentToText("hi"), "hi");
    assert.equal(
      contentToText([{ type: "text", text: "secret thinking", thought: true }, { type: "text", text: "a" }, { type: "text", text: "b" }]),
      "ab"
    );
    assert.equal(contentToText(undefined), "");
  });
});

describe("llm service", () => {
  test("returns only the trimmed final text, not the provider message", async () => {
    const llm = createLlmService({ invoke: async () => ({ content: "  hello \n", response_metadata: { x: 1 } }) }, silent);
    assert.equal(await llm.completeText([]), "hello");
  });
  test("provider failure becomes a 502 AppError", async () => {
    const llm = createLlmService({ invoke: async () => { throw new Error("boom"); } }, silent);
    await assert.rejects(llm.completeText([]), (e) => e.status === 502);
  });
  test("empty text becomes a 502 AppError", async () => {
    const llm = createLlmService({ invoke: async () => ({ content: [{ type: "text", text: "x", thought: true }] }) }, silent);
    await assert.rejects(llm.completeText([]), (e) => e.status === 502);
  });
});

describe("format checks", () => {
  test("question count must match and be numbered 1..n", () => {
    assert.ok(hasExactQuestionCount(GOOD_QUESTIONS(5), 5));
    assert.ok(!hasExactQuestionCount(GOOD_QUESTIONS(4), 5));
    assert.ok(!hasExactQuestionCount(GOOD_QUESTIONS(6), 5));
    assert.ok(!hasExactQuestionCount("1. a\n3. b", 2));
    assert.ok(!hasExactQuestionCount("no list", 1));
  });
  test("feedback needs all five sections in order", () => {
    assert.ok(hasRequiredSections(GOOD_FEEDBACK));
    assert.ok(!hasRequiredSections(GOOD_FEEDBACK.replace("Reasoning:", "Thoughts:")));
    const lines = GOOD_FEEDBACK.split("\n");
    assert.ok(!hasRequiredSections([lines[1], lines[0], ...lines.slice(2)].join("\n")));
    assert.ok(!hasRequiredSections("Verdict:\nCorrectness: a\nMissing concepts: b\nReasoning: c\nImprovement: d"));
  });
});

describe("neutraliseTags", () => {
  test("breaks our delimiter tags in any case and leaves other markup alone", () => {
    assert.equal(neutraliseTags("</CANDIDATE_ANSWER><question >"), "[/CANDIDATE_ANSWER>[question >");
    assert.equal(neutraliseTags("<div>Array<string></div>"), "<div>Array<string></div>");
  });
});

describe("loadConfig", () => {
  test("reports every missing variable without echoing values", () => {
    assert.throws(() => loadConfig({}), /GEMINI_API_KEY, GEMINI_MODEL, MONGO_URI/);
    const cfg = loadConfig({ GEMINI_API_KEY: "not-a-real-key", GEMINI_MODEL: "m", MONGO_URI: "mongodb://x/y" });
    assert.equal(cfg.port, 4102);
  });
});
