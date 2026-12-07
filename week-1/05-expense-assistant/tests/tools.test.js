import { test } from "node:test";
import assert from "node:assert/strict";
import { createExpenseStore } from "../src/expenseStore.js";
import { createExpenseTools } from "../src/tools.js";
import { runWithRequestContext } from "../src/agent/requestContext.js";
import { memoryLogger } from "./helpers/scriptedModel.js";

function setup() {
  const store = createExpenseStore();
  const logger = memoryLogger();
  const tools = Object.fromEntries(createExpenseTools(store, { logger }).map((t) => [t.name, t]));
  return { store, logger, tools };
}

test("five tools with distinct names", () => {
  const { tools } = setup();
  assert.deepEqual(Object.keys(tools).sort(), [
    "add_expense", "get_budget_status", "get_category_expenses", "get_expense_breakdown", "get_total_expenses",
  ]);
});

test("read tools return JSON from the store", async () => {
  const { tools } = setup();
  assert.equal(JSON.parse(await tools.get_total_expenses.invoke({})).total, 13500);
  assert.equal(JSON.parse(await tools.get_category_expenses.invoke({ category: "food" })).total, 2200);
  assert.equal(JSON.parse(await tools.get_expense_breakdown.invoke({})).highest.category, "shopping");
  assert.equal(JSON.parse(await tools.get_budget_status.invoke({})).remaining, 6500);
  assert.equal(JSON.parse(await tools.get_budget_status.invoke({ proposedAmount: 8000 })).exceedsBy, 1500);
});

test("invalid arguments are rejected", async () => {
  const { tools } = setup();
  await assert.rejects(tools.get_budget_status.invoke({ proposedAmount: -5 }));
  await assert.rejects(tools.get_category_expenses.invoke({}));
  await assert.rejects(tools.get_category_expenses.invoke({ category: "   " }));
  await assert.rejects(tools.add_expense.invoke({ category: "food", amount: 0 }));
  await assert.rejects(tools.add_expense.invoke({ category: "food", amount: 1.234 }));
  await assert.rejects(tools.add_expense.invoke({ category: "food", amount: 2_000_000 }));
  await assert.rejects(tools.add_expense.invoke({ amount: 10 }));
});

test("add_expense without authorization does not write and is logged", async () => {
  const { store, logger, tools } = setup();
  const out = JSON.parse(
    await runWithRequestContext(() => tools.add_expense.invoke({ category: "food", amount: 100 }), { writeAuthorized: false, writes: 0 })
  );
  assert.equal(out.added, false);
  assert.match(out.reason, /"authorizeWrite": true/);
  assert.equal(store.getTotalExpenses().total, 13500);
  assert.ok(logger.lines.some((l) => /WRITE attempt DENIED/.test(l)));
});

test("add_expense outside any request context is denied", async () => {
  const { store, tools } = setup();
  assert.equal(JSON.parse(await tools.add_expense.invoke({ category: "food", amount: 100 })).added, false);
  assert.equal(store.getTotalExpenses().total, 13500);
});

test("authorized add_expense writes once; the second write in the same request is denied", async () => {
  const { store, logger, tools } = setup();
  const [first, second] = await runWithRequestContext(
    async () => [
      JSON.parse(await tools.add_expense.invoke({ category: "food", amount: 100 })),
      JSON.parse(await tools.add_expense.invoke({ category: "food", amount: 100 })),
    ],
    { writeAuthorized: true, writes: 0 }
  );
  assert.equal(first.added, true);
  assert.equal(first.expense.id, 11);
  assert.match(first.note, /resets when the server restarts/);
  assert.equal(second.added, false);
  assert.equal(store.getTotalExpenses().total, 13600);
  assert.equal(logger.lines.filter((l) => /WRITE/.test(l)).length, 2);
});
