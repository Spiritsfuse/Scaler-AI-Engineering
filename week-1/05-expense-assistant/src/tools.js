import { tool } from "langchain";
import { z } from "zod";
import { getRequestContext } from "./agent/requestContext.js";

const hasAtMostTwoDecimals = (n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/**
 * Builds the five expense tools around one store. The callbacks run on our server;
 * the model only sees names, descriptions and schemas.
 */
export function createExpenseTools(store, { logger = console } = {}) {
  const getTotalExpenses = tool(async () => JSON.stringify(store.getTotalExpenses()), {
    name: "get_total_expenses",
    description:
      "Get the total amount spent across ALL categories this month (INR). Use for 'how much have I spent overall'. " +
      "For a single category use get_category_expenses; for budget left use get_budget_status.",
    schema: z.object({}),
  });

  const getCategoryExpenses = tool(async ({ category }) => JSON.stringify(store.getCategoryExpenses(category)), {
    name: "get_category_expenses",
    description:
      "Get the total spent in ONE category (for example food, travel, shopping, entertainment, utilities). " +
      "Returns {found:false} with the known categories when nothing is recorded for that category. " +
      "Call it once per category when the user asks about several.",
    schema: z.object({
      category: z.string().trim().min(1).max(40).describe("A single category name such as food or travel"),
    }),
  });

  const getExpenseBreakdown = tool(async () => JSON.stringify(store.getExpenseBreakdown()), {
    name: "get_expense_breakdown",
    description:
      "Get spending grouped by category, sorted highest first, with each share of the total, plus the highest and lowest category. " +
      "Use for 'where am I spending the most/least' and as the factual basis for saving suggestions.",
    schema: z.object({}),
  });

  const getBudgetStatus = tool(async ({ proposedAmount } = {}) => JSON.stringify(store.getBudgetStatus({ proposedAmount })), {
    name: "get_budget_status",
    description:
      "Get the monthly budget, total spent and remaining balance. Pass proposedAmount (INR) for questions like " +
      "'can I spend another 8000?' to get remainingAfterPurchase, affordable and exceedsBy computed in code.",
    schema: z.object({
      proposedAmount: z.number().positive().finite().optional().describe("Optional extra spend in INR to test against the remaining budget"),
    }),
  });

  const addExpense = tool(
    async ({ category, amount }) => {
      const ctx = getRequestContext();
      const attempt = `category=${JSON.stringify(category)} amount=${amount}`;
      if (ctx?.writeAuthorized !== true) {
        logger.info(`[expenses] req#${ctx?.requestId ?? "-"} WRITE attempt DENIED (not authorized): ${attempt}`);
        return JSON.stringify({
          added: false,
          reason: 'Not authorized. To record an expense, resend the request with "authorizeWrite": true.',
        });
      }
      if ((ctx.writes ?? 0) >= 1) {
        logger.info(`[expenses] req#${ctx.requestId} WRITE attempt DENIED (one write per request): ${attempt}`);
        return JSON.stringify({ added: false, reason: "Only one expense can be added per request." });
      }
      ctx.writes = (ctx.writes ?? 0) + 1;
      const record = store.addExpense({ category, amount });
      logger.info(`[expenses] req#${ctx.requestId} WRITE OK: id=${record.id} category=${record.category} amount=${record.amount}`);
      return JSON.stringify({
        added: true,
        expense: record,
        note: "Stored in memory only; resets when the server restarts.",
      });
    },
    {
      name: "add_expense",
      description:
        "Record a NEW expense. Only call when the user explicitly asks to add or record an expense. " +
        "The server rejects it unless the request was explicitly authorized; relay that reason to the user.",
      schema: z.object({
        category: z.string().trim().min(1).max(40).describe("Category of the new expense, e.g. food"),
        amount: z
          .number()
          .positive()
          .finite()
          .max(1_000_000)
          .refine(hasAtMostTwoDecimals, "amount must have at most 2 decimal places")
          .describe("Amount in INR, positive, at most 2 decimals"),
      }),
    }
  );

  return [getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus, addExpense];
}
