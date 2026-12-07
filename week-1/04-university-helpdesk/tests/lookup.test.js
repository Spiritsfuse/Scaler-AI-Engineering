import { test } from "node:test";
import assert from "node:assert/strict";
import { findUniversityInformation, normaliseTopic } from "../src/lookup.js";
import { getUniversityInformation } from "../src/tools.js";

test("exact topic is found", () => {
  const r = findUniversityInformation("library");
  assert.deepEqual(r, { found: true, topic: "library", information: "The library is open from 8 AM to 10 PM." });
});

test("case, spaces and aliases are normalised", () => {
  assert.equal(normaliseTopic("  Late   Submissions "), "late submissions");
  assert.equal(findUniversityInformation("  FEES ").topic, "fees");
  assert.equal(findUniversityInformation("Exams").topic, "examination");
  assert.equal(findUniversityInformation("late submission").topic, "assignments");
});

test("unknown topic returns a not-found result, never invented data", () => {
  const r = findUniversityInformation("hostel wifi password");
  assert.equal(r.found, false);
  assert.equal(r.requestedTopic, "hostel wifi password");
  assert.ok(r.availableTopics.includes("attendance"));
  assert.equal("information" in r, false);
});

test("tool.invoke validates its arguments with Zod", async () => {
  const ok = JSON.parse(await getUniversityInformation.invoke({ topic: "fees" }));
  assert.equal(ok.information, "The semester fee payment deadline is December 5.");

  const missing = JSON.parse(await getUniversityInformation.invoke({ topic: "parking" }));
  assert.equal(missing.found, false);

  await assert.rejects(() => getUniversityInformation.invoke({ topic: 42 }));
  await assert.rejects(() => getUniversityInformation.invoke({}));
});
