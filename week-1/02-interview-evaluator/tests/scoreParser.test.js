import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEvaluation } from "../src/scoreParser.js";

const base = (score) =>
  `Score: ${score}\nVerdict: v\nStrengths: s\nMissing concepts: m\nImproved answer: i\nFollow-up: f`;

test("accepts integers 0 to 10", () => {
  for (let n = 0; n <= 10; n += 1) assert.deepEqual(parseEvaluation(base(`${n}/10`)), { ok: true, score: n });
});

test("rejects out-of-range and malformed scores", () => {
  for (const s of ["11/10", "99/10", "100/10", "5", "5/100", "x/10", "5.5/10"]) {
    assert.equal(parseEvaluation(base(s)).ok, false, s);
  }
});

test("accepts multi-line sections", () => {
  const text = "Score: 8/10\nVerdict: Good\nStrengths: a\nb\nMissing concepts: c\nImproved answer: d\ne\nFollow-up: f?";
  assert.equal(parseEvaluation(text).ok, true);
});

test("rejects empty and non-string input", () => {
  assert.equal(parseEvaluation("").ok, false);
  assert.equal(parseEvaluation(undefined).ok, false);
});
