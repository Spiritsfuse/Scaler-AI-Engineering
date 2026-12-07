import { test } from "node:test";
import assert from "node:assert/strict";
import { createExpenseAgent, SYSTEM_PROMPT } from "../src/agent/expenseAgent.js";
import { createExpenseStore } from "../src/expenseStore.js";
import { ScriptedChatModel, toolResults, memoryLogger } from "./helpers/scriptedModel.js";

const build = (script, logger = memoryLogger()) => {
  const store = createExpenseStore();
  const model = new ScriptedChatModel(script);
  return { store, model, logger, agent: createExpenseAgent({ model, store, logger }) };
};

test("system prompt contains no expense figures", () => {
  for (const n of ["13,500", "13500", "5,500", "5500", "6,500", "20,000"]) assert.equal(SYSTEM_PROMPT.includes(n), false);
});

test("combined question: two tools run and the model receives the real numbers", async () => {
  const { agent, logger } = build([
    { toolCalls: [{ name: "get_expense_breakdown", args: {} }, { name: "get_budget_status", args: {} }] },
    (messages) => {
      const joined = toolResults(messages).join(" ");
      assert.match(joined, /"category":"shopping"/);
      assert.match(joined, /5500/);
      assert.match(joined, /"remaining":6500/);
      return { text: "Shopping is highest at INR 5,500. You have INR 6,500 left of INR 20,000." };
    },
  ]);
  const { text, toolCalls } = await agent.ask("Where am I spending the most and how much budget is left?");
  assert.match(text, /INR 6,500/);
  assert.deepEqual(toolCalls.map((c) => c.name), ["get_expense_breakdown", "get_budget_status"]);
  assert.ok(logger.lines.some((l) => /TOOL get_expense_breakdown called with \{\}/.test(l)));
  assert.ok(logger.lines.some((l) => /TOOL get_budget_status returned/.test(l)));
  assert.equal(logger.lines.some((l) => /WARN unverified/.test(l)), false);
});

test("affordability question passes proposedAmount and gets exceedsBy 1500", async () => {
  const { agent } = build([
    { toolCalls: [{ name: "get_budget_status", args: { proposedAmount: 8000 } }] },
    (messages) => {
      assert.match(toolResults(messages)[0], /"exceedsBy":1500/);
      return { text: "No, that exceeds your budget by INR 1,500." };
    },
  ]);
  const { text } = await agent.ask("Can I spend another INR 8,000?");
  assert.match(text, /INR 1,500/);
});

test("unknown category result reaches the model", async () => {
  const { agent } = build([
    { toolCalls: [{ name: "get_category_expenses", args: { category: "rent" } }] },
    (messages) => {
      assert.match(toolResults(messages)[0], /"found":false/);
      return { text: "There is no recorded category called rent." };
    },
  ]);
  assert.match((await agent.ask("How much did I spend on rent?")).text, /no recorded category/);
});

test("invented amount in the answer triggers a WARN log but the text is unchanged", async () => {
  const { agent, logger } = build([
    { toolCalls: [{ name: "get_total_expenses", args: {} }] },
    { text: "You spent INR 13,500; saving 20% would be INR 2,700." },
  ]);
  const { text } = await agent.ask("How can I reduce expenses?");
  assert.match(text, /INR 2,700/);
  assert.ok(logger.lines.some((l) => /WARN unverified amount 2700/.test(l)));
});

test("add_expense is denied without authorizeWrite and allowed with it", async () => {
  const call = { toolCalls: [{ name: "add_expense", args: { category: "food", amount: 300 } }] };
  const denied = build([call, { text: "Not authorized." }]);
  const r1 = await denied.agent.ask("Add INR 300 for food");
  assert.equal(JSON.parse(r1.toolCalls[0].result).added, false);
  assert.equal(denied.store.getTotalExpenses().total, 13500);

  const allowed = build([call, { text: "Added; resets on restart." }]);
  const r2 = await allowed.agent.ask("Add INR 300 for food", { authorizeWrite: true });
  assert.equal(JSON.parse(r2.toolCalls[0].result).added, true);
  assert.equal(allowed.store.getTotalExpenses().total, 13800);
});

test("two add_expense calls in one authorized request write only once", async () => {
  const add = { name: "add_expense", args: { category: "food", amount: 300 } };
  const { agent, store } = build([{ toolCalls: [add, add] }, { text: "Done." }]);
  await agent.ask("Add INR 300 for food twice", { authorizeWrite: true });
  assert.equal(store.getTotalExpenses().total, 13800);
});

test("authorization does not leak between requests", async () => {
  const add = { toolCalls: [{ name: "add_expense", args: { category: "food", amount: 10 } }] };
  const { agent, store } = build([add, { text: "ok" }, add, { text: "ok" }]);
  await agent.ask("add 10 food", { authorizeWrite: true });
  await agent.ask("add 10 food");
  assert.equal(store.getTotalExpenses().total, 13510);
});

test("invalid tool arguments become a short error, not a stack trace", async () => {
  const { agent } = build([
    { toolCalls: [{ name: "get_budget_status", args: { proposedAmount: -1 } }] },
    (messages) => {
      assert.doesNotMatch(toolResults(messages)[0], /\n\s+at /);
      return { text: "Sorry, that amount is invalid." };
    },
  ]);
  const { toolCalls } = await agent.ask("Can I spend -1?");
  assert.equal(toolCalls[0].ok, false);
});
