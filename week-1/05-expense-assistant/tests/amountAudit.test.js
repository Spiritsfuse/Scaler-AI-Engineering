import { test } from "node:test";
import assert from "node:assert/strict";
import { extractAmounts, findUnverifiedAmounts, auditAmounts } from "../src/agent/amountAudit.js";
import { memoryLogger } from "./helpers/scriptedModel.js";

test("extracts INR, rupee sign and Rs amounts", () => {
  assert.deepEqual(extractAmounts("INR 13,500 of ₹20,000, Rs. 6500 and Rs 1,250.50."), [13500, 20000, 6500, 1250.5]);
  assert.deepEqual(extractAmounts("no money here, 42 items"), []);
});

test("amounts present in tool results or the prompt are verified", () => {
  const results = ['{"total":13500,"remaining":6500}'];
  assert.deepEqual(findUnverifiedAmounts({ answer: "You spent INR 13,500; INR 6,500 left.", toolResults: results }), []);
  assert.deepEqual(findUnverifiedAmounts({ answer: "Another INR 8,000 is too much.", toolResults: results, prompt: "spend INR 8000?" }), []);
});

test("invented amounts are flagged", () => {
  assert.deepEqual(
    findUnverifiedAmounts({ answer: "Save 20%, about INR 1,100.", toolResults: ['{"total":13500}'] }),
    [1100]
  );
});

test("auditAmounts logs a WARN line and leaves the text alone", () => {
  const logger = memoryLogger();
  const unverified = auditAmounts({ answer: "INR 999 saved", toolCalls: [{ result: '{"total":13500}' }], prompt: "hi", logger, requestId: 7 });
  assert.deepEqual(unverified, [999]);
  assert.match(logger.lines[0], /^\[expenses\] req#7 WARN unverified amount 999/);
});
