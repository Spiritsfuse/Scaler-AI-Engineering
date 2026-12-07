import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseSearchResult, collectEvidence } from "../src/agent/searchEvidence.js";
import { applyGuards, stripUnretrievedUrls, ensureSources, normaliseUrl, REMOVED_LINK } from "../src/agent/guards.js";

test("analyseSearchResult: success needs no error key and non-empty results", () => {
  const ok = analyseSearchResult(JSON.stringify({ results: [{ url: "https://a.com/x" }, { url: "https://b.com" }] }));
  assert.deepEqual(ok, { ok: true, urls: ["https://a.com/x", "https://b.com"] });
  for (const bad of [
    JSON.stringify({ error: "boom" }),
    JSON.stringify({ results: [] }),
    JSON.stringify({ error: "x", results: [{ url: "https://a.com" }] }),
    "not json",
    "",
    undefined,
    null,
    "[1,2]",
  ]) {
    assert.deepEqual(analyseSearchResult(bad), { ok: false, urls: [] });
  }
});

test("collectEvidence counts calls and collects urls only from successful searches", () => {
  const e = collectEvidence([
    { name: "tavily_search", ok: true, result: JSON.stringify({ error: "x" }) },
    { name: "tavily_search", ok: true, result: JSON.stringify({ results: [{ url: "https://a.com" }] }) },
    { name: "tavily_search", ok: false, result: JSON.stringify({ results: [{ url: "https://thrown.com" }] }) },
    { name: "other", ok: true, result: JSON.stringify({ results: [{ url: "https://other.com" }] }) },
  ]);
  assert.equal(e.searchCalls, 3);
  assert.equal(e.successfulSearches, 1);
  assert.deepEqual([...e.urls], ["https://a.com"]);
});

test("normaliseUrl ignores host case, trailing slash and fragment", () => {
  assert.equal(normaliseUrl("https://EXAMPLE.com/a/#x"), normaliseUrl("https://example.com/a"));
});

test("stripUnretrievedUrls keeps retrieved links (with punctuation) and removes others", () => {
  const urls = new Set(["https://jobs.example.com/a/", "https://x.org/p"]);
  const input = "See https://JOBS.example.com/a, and (https://x.org/p#top). Fake: https://fake.io/z.";
  const { text, removed } = stripUnretrievedUrls(input, urls);
  assert.equal(removed, 1);
  assert.match(text, /https:\/\/JOBS\.example\.com\/a,/);
  assert.match(text, /\(https:\/\/x\.org\/p#top\)\./);
  assert.ok(text.includes(`${REMOVED_LINK}.`));
  assert.ok(!text.includes("fake.io"));
});

test("ensureSources appends up to 5 urls only when none is present", () => {
  const urls = new Set(Array.from({ length: 7 }, (_, i) => `https://s${i}.com`));
  const a = ensureSources("no links", urls);
  assert.equal(a.appended, true);
  assert.equal((a.text.match(/^- /gm) ?? []).length, 5);
  assert.equal(ensureSources("see https://s1.com", urls).appended, false);
});

test("applyGuards refuses when there was no successful search", () => {
  const none = applyGuards("text", { searchCalls: 0, successfulSearches: 0, urls: new Set() });
  assert.equal(none.ok, false);
  assert.match(none.reason, /never called/);
  const failed = applyGuards("text", { searchCalls: 2, successfulSearches: 0, urls: new Set() });
  assert.equal(failed.ok, false);
  assert.match(failed.reason, /2 search call/);
});

import { missingRoadmapWeeks } from "../src/agent/guards.js";

test("missingRoadmapWeeks lists absent weeks and does not confuse Week 1 with Week 10", () => {
  assert.deepEqual(missingRoadmapWeeks("Week 1: a\nWeek 2: b\nWeek 4: d", 4), [3]);
  assert.deepEqual(missingRoadmapWeeks("Week 10: x", 1), [1]);
  assert.deepEqual(missingRoadmapWeeks("Week 1: a Week 2: b", 2), []);
});
