import { test } from "node:test";
import assert from "node:assert/strict";
import { applyGuards } from "../src/agent/guards.js";

const silent = { info() {}, error() {}, warn() {} };
const searchCall = (content) => ({ name: "tavily_search", args: { query: "q" }, ok: true, result: JSON.stringify(content) });

test("appends retrieved sources when the answer cites search without real links", () => {
  const toolCalls = [searchCall({ results: [{ url: "https://shop.example/a", title: "A" }, { url: "https://shop.example/b", title: "B" }] })];
  const { text } = applyGuards({ text: "Online prices vary (Sources: [1], [2]).", toolCalls, logger: silent });
  assert.match(text, /Sources \(retrieved by search\):\n- https:\/\/shop\.example\/a\n- https:\/\/shop\.example\/b$/);
});

test("does not append sources when a retrieved link is already present", () => {
  const toolCalls = [searchCall({ results: [{ url: "https://shop.example/a" }] })];
  const { text } = applyGuards({ text: "See https://shop.example/a.", toolCalls, logger: silent });
  assert.equal(text, "See https://shop.example/a.");
});

test("no sources section for internal-only answers", () => {
  const { text } = applyGuards({ text: "Store price is INR 90,000.", toolCalls: [], logger: silent });
  assert.equal(text, "Store price is INR 90,000.");
});
