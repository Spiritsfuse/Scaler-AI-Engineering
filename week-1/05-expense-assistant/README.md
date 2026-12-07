# 05 - AI Smart Expense Assistant

Week 1, Assignment 05. A multi-tool LangChain agent that answers natural-language questions about spending, works out the remaining budget and gives suggestions grounded in the data. All money maths is deterministic JavaScript; the model only chooses tools and phrases the answer. Bonus included: an `add_expense` tool behind an explicit, code-enforced authorization check.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Stack

| Package | Version |
| --- | --- |
| express | ^5.3.0 |
| dotenv | ^18.0.10 |
| langchain | ^1.6.10 |
| @langchain/core | ^1.5.2 |
| @langchain/google | ^0.2.18 |
| zod | ^4.6.7 |

Node 20+ and ESM. Model client: `ChatGoogle({ model, apiKey, maxRetries: 2 })`; temperature is never set.

## Setup and run

```bash
npm install
cp .env.example .env     # then fill in GEMINI_API_KEY and GEMINI_MODEL
npm start                # http://localhost:4005
npm test                 # offline, no API key needed
```

Environment variables: `GEMINI_API_KEY`, `GEMINI_MODEL` (for example `gemini-3.5-flash-lite`), `PORT` (default 4005).

## Endpoint

`POST /expenses/chat`

```json
{ "prompt": "Where am I spending the most money and how much budget is left?" }
```

Optional `"authorizeWrite": true` (strict boolean) permits one `add_expense` write for that request only.

| Status | Body |
| --- | --- |
| 200 | `{ "response": "..." }` and nothing else |
| 400 | `{ "error": "Invalid request", "details": [{ "field", "message" }] }` for a missing, blank, non-string or over-1000-character prompt, a non-boolean `authorizeWrite`, or malformed JSON |
| 502 | Generic message when the model call throws or returns an empty answer |

`GET /health` returns `{ "status": "ok" }`.

## Tools

| Name | Input | Output |
| --- | --- | --- |
| get_total_expenses | `{}` | `{ currency, total, formatted, recordCount }` |
| get_category_expenses | `{ category: string (1-40) }` | `{ found:true, category, total, formatted, recordCount }` or `{ found:false, category, message, knownCategories }` |
| get_expense_breakdown | `{}` | `{ categories: [{ category, total, formatted, sharePercent }] sorted desc, highest, lowest, total }` |
| get_budget_status | `{ proposedAmount?: positive number }` | `{ budget, totalSpent, remaining }` plus, when proposed, `{ proposedAmount, remainingAfterPurchase, affordable, exceedsBy }` |
| add_expense | `{ category: string (1-40), amount: positive, max 1,000,000, 2 decimals }` | `{ added:true, expense, note }` or `{ added:false, reason }` |

`proposedAmount` uses `.optional()` and never `.default()`, which breaks Gemini tool schemas.

## Rules enforced in code, not in the prompt

- **Money maths in JavaScript, in integer paise.** `src/expenseStore.js` converts to paise (`Math.round(x * 100)`), sums integers and returns rupees, so `0.1 + 0.2` is exactly `0.3`. The model never calculates; the system prompt forbids it and `get_budget_status` accepts `proposedAmount` so "can I spend X?" is answered by code.
- **Write permission.** `add_expense` reads `writeAuthorized` from a per-request context (AsyncLocalStorage) that is set only from the request body's `authorizeWrite === true`. Without it the tool returns `{ added:false, reason }` and writes nothing, whatever the prompt says.
- **One write per request.** A per-request counter denies a second `add_expense`, stopping duplicate inserts. Every attempt, authorized or denied, is logged.
- **Amount audit.** `src/agent/amountAudit.js` extracts each `INR n`, `Rs n` and rupee-sign amount from the final answer and checks it against the numbers in this request's tool results and the user's prompt. Anything else logs `[expenses] WARN unverified amount ...`. The text is not altered.
- **Safe tool errors.** Invalid tool arguments become a short ToolMessage; stack traces never reach the model or client.
- Starter data is frozen and copied into the store; it is never mutated.

Writes are stored in memory only and reset when the server restarts. Run the write demos in `requests.http` last, or restart the server afterwards, so the acceptance values stay at the reference numbers.

## Tests

`npm test` runs 39 offline tests with a scripted fake chat model: store reference values, unknown category, proposed amount, paise precision and no-mutation; tool schema validation (negative, zero, 3-decimal, missing); add_expense unauthorized, authorized and second write; a two-tool agent flow asserting the model received the real numbers; tool log lines; request validation (including `authorizeWrite: "yes"` giving 400), 502 on model error and on empty answer; and the amount audit.

## Acceptance tests

Requests are in `requests.http` (VS Code REST Client). Wording of the answer varies; the facts must match.

| # | Prompt | Request name | Expected |
| --- | --- | --- | --- |
| 1 | How much have I spent? | total_spent | INR 13,500 |
| 2 | How much did I spend on food? | food_spend | INR 2,200 |
| 3 | Which category is highest? | highest_category | Shopping (INR 5,500) |
| 4 | How much budget remains? | budget_remaining | INR 6,500 |
| 5 | Can I spend another INR 8,000? | proposed_spend | Exceeds budget by INR 1,500 |
| 6 | How can I reduce expenses? | reduce_expenses | Suggestions grounded in the breakdown, labelled as suggestions |
| 7 | How much did I spend on rent? | unknown_category | No recorded category |
| - | Combined question from the brief | combined_question | Shopping INR 5,500; INR 13,500 of INR 20,000 spent; INR 6,500 left |
| - | Empty prompt | empty_prompt | 400 |
| - | add without authorization | add_expense_unauthorized | Refusal explaining `authorizeWrite`; nothing written |
| - | add with `"authorizeWrite": true` | add_expense_authorized | Added; mentions in-memory reset |

## Live results

Run on 8 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`), sent from Postman. Screenshots: [`evidence/screenshots/`](evidence/screenshots/). Server log with every tool call, write attempt and answer: [`evidence/logs/live-run.log`](evidence/logs/live-run.log).

| # | Prompt | Status | Tool calls (from the log) | Answer (excerpt) | Expected | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | How much have I spent? | 200 | `get_total_expenses` | "a total of INR 13,500" | INR 13,500 | Pass | [01](evidence/screenshots/01-total_spent.png) |
| 2 | How much did I spend on food? | 200 | `get_category_expenses {food}` | "INR 2,200 on food" | INR 2,200 | Pass | [02](evidence/screenshots/02-food_spend.png) |
| 3 | Which category is highest? | 200 | `get_expense_breakdown` | "shopping with a total of INR 5,500" | Shopping | Pass | [03](evidence/screenshots/03-highest_category.png) |
| 4 | How much budget remains? | 200 | `get_budget_status` | "remaining budget is INR 6,500" | INR 6,500 | Pass | [04](evidence/screenshots/04-budget_remaining.png) |
| 5 | Can I spend another INR 8,000? | 200 | `get_budget_status {proposedAmount: 8000}` | "would exceed your budget by INR 1,500" | Exceeds by INR 1,500 | Pass | [05](evidence/screenshots/05-proposed_spend.png) |
| 6 | How can I reduce expenses? | 200 | `get_expense_breakdown` | "Shopping is your highest category, totaling INR 5,500 (40.7% ...)" | Grounded in breakdown | Pass | [06](evidence/screenshots/06-reduce_expenses.png) |
| 7 | How much did I spend on rent? | 200 | `get_category_expenses {rent}` -> not found | "no recorded expenses for rent" | No recorded category | Pass | [07](evidence/screenshots/07-unknown_category.png) |
| 8 | Most spending and budget left? (brief example) | 200 | `get_expense_breakdown`, `get_budget_status` | "shopping ... INR 5,500 ... remaining budget is INR 6,500" | Both facts | Pass | [08](evidence/screenshots/08-combined_question.png) |
| 9 | Extra: blank prompt | 400 | none | `prompt must not be empty` | 400 | Pass | [09](evidence/screenshots/09-empty_prompt.png) |
| 10 | Extra: `authorizeWrite: "yes"` | 400 | none | `authorizeWrite must be a boolean (true or false)` | 400 | Pass | [10](evidence/screenshots/10-bad_authorize.png) |
| 11 | Bonus: add INR 300 food, no authorization | 200 | `add_expense` -> log: `WRITE attempt DENIED` | "could not be added because it is not authorized" | Refused in code | Pass | [11](evidence/screenshots/11-add_expense_unauthorized.png) |
| 12 | Bonus: same, `authorizeWrite: true` | 200 | `add_expense` -> log: `WRITE OK: id=11` | "successfully added ... stored in memory only and will reset when the server restarts" | Written | Pass | [12](evidence/screenshots/12-add_expense_authorized.png) |
| 13 | Bonus: totals after the write | 200 | `get_total_expenses`, `get_category_expenses {food}` | "INR 13,800 in total and INR 2,500 on food" | +300 | Pass | [13](evidence/screenshots/13-total_after_write.png) |

Every amount in every answer appeared in that request's tool results or prompt: the amount audit logged no warnings in this run. The model never did arithmetic of its own; the INR 1,500 shortfall came from `get_budget_status` (`exceedsBy: 1500`).

## Evidence

- Postman screenshots of every request in the table above, full resolution: [`evidence/screenshots/`](evidence/screenshots/)
- Server terminal log of the live run (prompts, every model and tool call, results, final answers): [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Postman collection with the same requests, ready to import: [`evidence/postman_collection.json`](evidence/postman_collection.json)
- The same requests for the VS Code REST Client: [`requests.http`](requests.http)
