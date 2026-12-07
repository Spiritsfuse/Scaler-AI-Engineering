import { expenses as starterExpenses, monthlyBudget as starterBudget } from "./data/expenses.js";

const CURRENCY = "INR";
const formatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

const toPaise = (rupees) => Math.round(rupees * 100);
const toRupees = (paise) => paise / 100;
const format = (paise) => `${CURRENCY} ${formatter.format(toRupees(paise))}`;

/**
 * In-memory expense store. ALL money maths lives here, in integer paise, so the LLM never
 * calculates and floating point drift (0.1 + 0.2) cannot leak into answers.
 * The starter data is copied, never mutated.
 */
export function createExpenseStore({ expenses = starterExpenses, monthlyBudget = starterBudget } = {}) {
  const records = expenses.map((e) => ({ id: e.id, category: String(e.category).trim().toLowerCase(), paise: toPaise(e.amount) }));
  const budgetPaise = toPaise(monthlyBudget);

  const sum = (list) => list.reduce((acc, r) => acc + r.paise, 0);
  const knownCategories = () => [...new Set(records.map((r) => r.category))].sort();

  function normaliseCategory(input) {
    const key = String(input ?? "").trim().toLowerCase();
    const known = knownCategories();
    if (known.includes(key)) return key;
    if (key.endsWith("s") && known.includes(key.slice(0, -1))) return key.slice(0, -1);
    return key;
  }

  function getTotalExpenses() {
    const total = sum(records);
    return { currency: CURRENCY, total: toRupees(total), formatted: format(total), recordCount: records.length };
  }

  function getCategoryExpenses(category) {
    const key = normaliseCategory(category);
    const matching = records.filter((r) => r.category === key);
    if (matching.length === 0) {
      return {
        found: false,
        category: key,
        message: "No expenses recorded for this category.",
        knownCategories: knownCategories(),
      };
    }
    const total = sum(matching);
    return { found: true, category: key, currency: CURRENCY, total: toRupees(total), formatted: format(total), recordCount: matching.length };
  }

  function getExpenseBreakdown() {
    const grand = sum(records);
    const totals = new Map();
    for (const r of records) totals.set(r.category, (totals.get(r.category) ?? 0) + r.paise);
    const categories = [...totals.entries()]
      .map(([category, paise]) => ({
        category,
        total: toRupees(paise),
        formatted: format(paise),
        sharePercent: grand === 0 ? 0 : Math.round((paise * 1000) / grand) / 10,
        paise,
      }))
      .sort((a, b) => b.paise - a.paise || a.category.localeCompare(b.category))
      .map(({ paise, ...rest }) => rest);
    const pick = (c) => (c ? { category: c.category, total: c.total, formatted: c.formatted } : null);
    return {
      currency: CURRENCY,
      categories,
      highest: pick(categories[0]),
      lowest: pick(categories[categories.length - 1]),
      total: toRupees(grand),
      formatted: format(grand),
    };
  }

  function getBudgetStatus({ proposedAmount } = {}) {
    const spent = sum(records);
    const remaining = budgetPaise - spent;
    const status = {
      currency: CURRENCY,
      budget: toRupees(budgetPaise),
      totalSpent: toRupees(spent),
      remaining: toRupees(remaining),
      formatted: { budget: format(budgetPaise), totalSpent: format(spent), remaining: format(remaining) },
    };
    if (proposedAmount !== undefined) {
      if (!Number.isFinite(proposedAmount) || proposedAmount <= 0) throw new Error("proposedAmount must be a positive finite number");
      const after = remaining - toPaise(proposedAmount);
      status.proposedAmount = proposedAmount;
      status.remainingAfterPurchase = toRupees(after);
      status.affordable = after >= 0;
      status.exceedsBy = toRupees(Math.max(0, -after));
      status.formatted.exceedsBy = format(Math.max(0, -after));
    }
    return status;
  }

  function addExpense({ category, amount }) {
    const key = normaliseCategory(category);
    if (!key || key.length > 40) throw new Error("category must be 1 to 40 characters");
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("amount must be a positive finite number");
    const id = records.reduce((max, r) => Math.max(max, r.id), 0) + 1;
    records.push({ id, category: key, paise: toPaise(amount) });
    return { id, category: key, amount: toRupees(toPaise(amount)) };
  }

  return { getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus, addExpense };
}
