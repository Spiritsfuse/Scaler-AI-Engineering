import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { withTrace } from "../src/debugTrace.js";

const base = { GEMINI_API_KEY: "not-a-real-key", GEMINI_MODEL: "some-model" };

test("config defaults: map mode, port 4201, trace off", () => {
  const c = loadConfig(base);
  assert.equal(c.memoryMode, "map");
  assert.equal(c.port, 4201);
  assert.equal(c.debugTrace, false);
});

test("config accepts other modes, DEBUG_TRACE=true and rejects bad mode / missing vars", () => {
  assert.equal(loadConfig({ ...base, MEMORY_MODE: "Array", DEBUG_TRACE: "true" }).memoryMode, "array");
  assert.equal(loadConfig({ ...base, DEBUG_TRACE: "true" }).debugTrace, true);
  assert.throws(() => loadConfig({ ...base, MEMORY_MODE: "redis" }), /MEMORY_MODE/);
  assert.throws(() => loadConfig({ GEMINI_MODEL: "x" }), /GEMINI_API_KEY/);
});

test("trace logs role and at most 80 characters per message, then calls the model", async () => {
  const lines = [];
  const seen = [];
  const model = withTrace({ invoke: async (m) => (seen.push(m), "ok") }, { info: (l) => lines.push(l) });
  const messages = [
    { role: "system", content: "S" },
    { role: "user", content: "x".repeat(200) },
  ];
  assert.equal(await model.invoke(messages), "ok");
  assert.equal(seen[0], messages);
  assert.match(lines[0], /2 message\(s\)/);
  assert.match(lines[1], /system: "S"/);
  assert.equal(lines[2], `[trace]   2. user: "${"x".repeat(80)}"`);
});
