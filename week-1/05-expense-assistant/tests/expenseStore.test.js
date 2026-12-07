import { test } from "node:test";
import assert from "node:assert/strict";
import { createExpenseStore } from "../src/expenseStore.js";
import { expenses, monthlyBudget } from "../src/data/expenses.js";

const store = () => createExpenseStore({ expenses, monthlyBudget });

test("total matches the brief", () => {
  assert.deepEqual(store().getTotalExpenses(), { currency: "INR", total: 13500, formatted: "INR 13,500", recordCount: 10 });
});

test("category totals match the brief, including plural and case variants", () => {
  const s = store();
  const want = { food: 2200, travel: 1800, shopping: 5500, entertainment: 2200, utilities: 1800 };
  for (const [c, total] of Object.entries(want)) {
    const r = s.getCategoryExpenses(c);
    assert.equal(r.found, true);
    assert.equal(r.total, total);
  }
  assert.equal(s.getCategoryExpenses("  FOODS ").total, 2200);
  assert.equal(s.getCategoryExpenses("food").formatted, "INR 2,200");
});

test("unknown category returns found:false with known categories", () => {
  const r = store().getCategoryExpenses("rent");
  assert.equal(r.found, false);
  assert.equal(r.message, "No expenses recorded for this category.");
  assert.deepEqual(r.knownCategories, ["entertainment", "food", "shopping", "travel", "utilities"]);
});

test("breakdown is sorted desc with shares, highest and lowest", () => {
  const b = store().getExpenseBreakdown();
  assert.equal(b.categories[0].category, "shopping");
  assert.equal(b.categories[0].sharePercent, 40.7);
  assert.deepEqual(b.categories.map((c) => c.total), [5500, 2200, 2200, 1800, 1800]);
  assert.equal(b.highest.category, "shopping");
  assert.equal(b.highest.total, 5500);
  assert.equal(b.lowest.total, 1800);
  assert.equal(b.total, 13500);
});

test("budget status and proposed amount", () => {
  const s = store();
  assert.deepEqual(
    (({ budget, totalSpent, remaining }) => ({ budget, totalSpent, remaining }))(s.getBudgetStatus()),
    { budget: 20000, totalSpent: 13500, remaining: 6500 }
  );
  const over = s.getBudgetStatus({ proposedAmount: 8000 });
  assert.equal(over.affordable, false);
  assert.equal(over.exceedsBy, 1500);
  assert.equal(over.remainingAfterPurchase, -1500);
  const ok = s.getBudgetStatus({ proposedAmount: 6500 });
  assert.equal(ok.affordable, true);
  assert.equal(ok.exceedsBy, 0);
});

test("starter data is never mutated", () => {
  const before = JSON.stringify(expenses);
  const s = store();
  s.addExpense({ category: "food", amount: 100 });
  assert.equal(JSON.stringify(expenses), before);
  assert.equal(expenses.length, 10);
  assert.equal(store().getTotalExpenses().total, 13500); // a fresh store is unaffected
  assert.equal(s.getTotalExpenses().total, 13600);
});

test("addExpense assigns the next id and validates", () => {
  const s = store();
  assert.deepEqual(s.addExpense({ category: " Food ", amount: 50.5 }), { id: 11, category: "food", amount: 50.5 });
  assert.throws(() => s.addExpense({ category: "food", amount: 0 }));
  assert.throws(() => s.addExpense({ category: "food", amount: Infinity }));
});

test("paise arithmetic avoids float drift", () => {
  const s = createExpenseStore({
    expenses: [
      { id: 1, category: "a", amount: 0.1 },
      { id: 2, category: "a", amount: 0.2 },
    ],
    monthlyBudget: 1,
  });
  assert.equal(s.getTotalExpenses().total, 0.3);
  assert.equal(s.getBudgetStatus().remaining, 0.7);
});

test("empty data is handled", () => {
  const s = createExpenseStore({ expenses: [], monthlyBudget: 100 });
  assert.equal(s.getTotalExpenses().total, 0);
  assert.equal(s.getExpenseBreakdown().highest, null);
  assert.equal(s.getCategoryExpenses("food").found, false);
});
