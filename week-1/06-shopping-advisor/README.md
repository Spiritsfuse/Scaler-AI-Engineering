# Week 1 / Assignment 06 - AI Shopping Advisor and Market Comparison Agent

An Express API with one LangChain agent that combines four internal catalogue tools (lookup, filter, stock, bundle price) with Tavily web search. Store facts come only from the internal tools; Tavily is used only for external prices and comparisons. Business rules (filtering, budget maths, RAM parsing, stock flags) run in JavaScript, and code-level guards check the agent's final text for unverified links and failed searches.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Stack

| Package | Version |
| --- | --- |
| express | ^5.3.0 |
| dotenv | ^18.0.10 |
| langchain | ^1.6.10 |
| @langchain/core | ^1.5.2 |
| @langchain/google | ^0.2.18 |
| @langchain/tavily | ^1.2.1 |
| zod | ^4.6.7 |

Node 20 or newer. ChatGoogle is created once with `maxRetries: 2`; no temperature is set.

## Setup and run

```bash
npm install
cp .env.example .env     # then fill in GEMINI_API_KEY, GEMINI_MODEL and TAVILY_API_KEY
npm start                # http://localhost:4006
npm test                 # offline: fake model and fake search tool, no API calls
```

| Variable | Purpose |
| --- | --- |
| GEMINI_API_KEY | Required. Checked for presence only, never printed. |
| GEMINI_MODEL | Required, e.g. `gemini-3.5-flash-lite`. |
| TAVILY_API_KEY | Required. Checked for presence only, never printed. |
| SIMULATE_SEARCH_FAILURE | Optional. `true` replaces Tavily with a stand-in `tavily_search` tool that returns `{"error":"Simulated search failure (SIMULATE_SEARCH_FAILURE=true)"}`. Used to produce failure evidence. |
| PORT | Optional, default 4006. |

## Endpoint

`POST /shopping/chat`

Request: `{ "prompt": "..." }` - trimmed, non-blank, at most 1000 characters.

| Status | Body |
| --- | --- |
| 200 | `{ "response": "..." }` (final text only; no tool calls or tool output) |
| 400 | `{ "error": "Invalid request", "details": [{ "field", "message" }] }`; malformed JSON gives `{ "error": "Request body must be valid JSON" }` |
| 502 | Generic message when the model call throws or the final answer is empty. No upstream details. |

`GET /health` returns `{ "status": "ok" }`. Every log line is prefixed `[shopping]` and shows each model turn and each tool call with arguments, result preview and duration.

## Tools

| Tool | Kind | Input | Responsibility |
| --- | --- | --- | --- |
| search_product | custom | productName | Exact lookup of one product: price, RAM, stock, purchasableNow. Ambiguous names return candidates. |
| filter_products | custom | category, maxPrice? (non-negative, finite), minRamGB? (int 1-128) | Filter by category, budget and RAM. Returns out-of-stock matches too, flagged. |
| check_stock | custom | productName | Availability only: stock, in_stock/out_of_stock, purchasableNow. |
| calculate_bundle_price | custom (bonus) | items[1-10] of {productName, quantity 1-20}, budget? | Combined price, per-line totals, budget verdict, unavailable and unknown items. |
| tavily_search | external | query | External prices and specifications only (`maxResults: 5`, `topic: general`, `searchDepth: basic`). |

Optional fields use `.optional()`, never `.default()`, which breaks Gemini tool schemas.

## Code-enforced rules

- **Filtering in JavaScript.** `src/catalog.js` does all category, price, RAM and sum logic. The model only chooses tools and explains.
- **Inclusive maxPrice.** `price <= maxPrice`, so a laptop priced exactly at the budget is included.
- **RAM parsing.** `"16GB"` is parsed to the number 16 with `parseRamGB`. Products with no RAM field (accessories) are excluded by any RAM filter; this is a deliberate decision, covered by a test.
- **Stock flags.** Every product carries `stock`, `availability` (`in_stock` / `out_of_stock`) and `purchasableNow`. Out-of-stock products are returned so they can be disclosed, and the prompt forbids presenting them as buyable.
- **Name matching.** Names are normalised (lower-case, punctuation stripped, spaces collapsed). Exact match first, then a unique partial match; several partial matches return `ambiguous` with candidates (for example "book" matches ASUS Vivobook and MacBook Air).
- **Tavily error-as-data.** Tavily reports failures and empty results as data (`{ "error": ... }` or empty `results`) instead of throwing. Each `tavily_search` call is judged from its ToolMessage: success means no `error` and a non-empty `results` array.
- **URL guard.** Every http(s) URL in the final text (trailing `.,;:)]>"'` stripped) is compared, after normalisation (lower-case host, no trailing slash, no fragment), with the URLs returned by `tavily_search` in the same request. Others become `[link removed: not returned by search]`, and the count is logged.
- **Retrieved sources attached.** If at least one search succeeded but no retrieved URL is left in the answer (for example the model wrote "[1]" style citations), the guard appends `Sources (retrieved by search):` with up to 5 of the URLs Tavily actually returned.
- **Search-failure note.** If `tavily_search` was called and every call failed, the text gets: "Note: the external price search failed, so no online prices could be verified. Store prices above come from our catalogue." The request still returns 200 because the store data is valid.
- **Tool errors.** A thrown tool error is converted into a short ToolMessage; no stack trace reaches the model or the client.

## Tests

`npm test` runs 52 offline tests (Node test runner): catalogue functions (MacBook Air 90000, laptops at or below 60000, inclusive budget, 16GB filter, unknown and ambiguous products, bundle maths and stock flags), `tool.invoke` with valid and invalid arguments, agent flows with a scripted fake model and a fake `tavily_search` (internal-only, comparison, fabricated link stripped, error-as-data and empty results, note appended, retrieved sources appended when the answer cites search without links), and HTTP validation plus 502 paths.

## Acceptance table

| # | Prompt | Expected behaviour | requests.http name |
| --- | --- | --- | --- |
| 1 | Price of MacBook Air? | Internal lookup: INR 90,000 | `price_macbook_air` |
| 2 | Laptops under or equal to INR 60,000? | Lenovo, ASUS and Dell; disclose stock | `laptops_under_60000` |
| 3 | Is Dell Inspiron available? | Out of stock | `dell_available` |
| 4 | Recommend an available 16GB laptop within INR 60,000 | ASUS Vivobook | `recommend_16gb` |
| 5 | Compare ASUS Vivobook with online prices | Internal tool and Tavily; disclose model uncertainty | `compare_asus_online` |
| 6 | Laptop and accessories within INR 60,000 | Multiple lookups and budget-aware suggestion | `laptop_and_accessories` |
| 7 | What is an operating system? | Direct LLM answer | `operating_system` |
| - | Brief example prompt | ASUS Vivobook recommended, Dell disclosed as out of stock | `brief_example` |
| Bonus | Bundle within a budget | calculate_bundle_price | `bonus_bundle` |
| - | Empty prompt | 400 | `empty_prompt` |

## Live results

Run on 8 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`) and real Tavily search, sent from Postman. Screenshots: [`evidence/screenshots/`](evidence/screenshots/). Server log with every tool call, Tavily result and link-guard decision: [`evidence/logs/live-run.log`](evidence/logs/live-run.log).

| # | Prompt | Status | Tool calls (from the log) | Answer (excerpt) | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Price of MacBook Air? | 200 | `search_product` (no web search) | "store price of the MacBook Air is INR 90,000" | Pass | [01](evidence/screenshots/01-price_macbook_air.png) |
| 2 | Laptops under or equal to INR 60,000? | 200 | `filter_products {laptop, maxPrice 60000}` | Lenovo IdeaPad (in stock), ASUS Vivobook (in stock), Dell Inspiron (out of stock) | Pass | [02](evidence/screenshots/02-laptops_under_60000.png) |
| 3 | Is Dell Inspiron available? | 200 | `check_stock` | "currently out of stock" | Pass | [03](evidence/screenshots/03-dell_available.png) |
| 4 | Available 16GB laptop within INR 60,000 | 200 | `filter_products {minRamGB 16, maxPrice 60000}` | Recommends ASUS Vivobook (INR 55,000, in stock); says Dell is out of stock | Pass (see note) | [04](evidence/screenshots/04-recommend_16gb.png) |
| 5 | Compare ASUS Vivobook with online prices | 200 | `search_product`, `tavily_search` | Store price INR 55,000 vs online range with real asus.com and cashkr.com links; says exact like-for-like comparison depends on the configuration | Pass | [05](evidence/screenshots/05-compare_asus_online.png) |
| 6 | Laptop and accessories within INR 60,000 | 200 | 2x `filter_products`, 4x `calculate_bundle_price` | Budget-checked bundles from store data; Dell flagged out of stock | Pass | [06](evidence/screenshots/06-laptop_and_accessories.png) |
| 7 | What is an operating system? | 200 | none | Direct general answer | Pass | [07](evidence/screenshots/07-operating_system.png) |
| 8 | Brief example (student, 60000, 16GB) | 200 | `filter_products` | ASUS Vivobook recommended; Dell mentioned as out of stock | Pass | [08](evidence/screenshots/08-brief_example.png) |
| 9 | Bonus: ASUS + mouse + keyboard within INR 60,000? | 200 | `calculate_bundle_price` | "Yes ... within your INR 60,000 budget" (55,000 + 1,500 + 3,500 = 60,000, computed in JS) | Pass | [09](evidence/screenshots/09-bonus_bundle.png) |
| 10 | Extra: blank prompt | 400 | none | `prompt must not be empty` | Pass | [10](evidence/screenshots/10-empty_prompt.png) |

Internal questions (rows 1-4, 6, 8, 9) never called Tavily; web search ran only for the explicit online comparison.

Notes, kept honest:
- Row 4: the wording "The Dell Inspiron ... is also available at INR 60,000, but it is currently out of stock" uses "available" loosely, but it states the stock status and recommends only the in-stock ASUS.
- **What the live runs changed.** In the first pass, row 5 cited "[1]" and "[2]" without URLs. The guard now appends the retrieved links whenever a search succeeded but no retrieved URL is in the answer. The re-run (after the "guard fix" marker in the log) contains real retrieved links.

## Evidence

- Postman screenshots of every request in the table above, full resolution: [`evidence/screenshots/`](evidence/screenshots/)
- Server terminal log of the live run (prompts, every model and tool call, results, final answers): [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Postman collection with the same requests, ready to import: [`evidence/postman_collection.json`](evidence/postman_collection.json)
- The same requests for the VS Code REST Client: [`requests.http`](requests.http)
