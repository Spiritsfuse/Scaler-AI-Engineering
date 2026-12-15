# Week 1 - LLM Apps and Agents with Gemini, LangChain and Tavily

Six independent Express back ends, from a single Gemini SDK call up to a multi-tool agent that mixes internal business logic with web research. Each folder installs, tests and runs on its own.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [AI Engineering Week 1 assignments](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/tree/main/assignments/week-1)

## Assignments

| # | Assignment | Endpoint | Port | Main concept | Offline tests | Live acceptance |
| --- | --- | --- | --- | --- | ---: | --- |
| 01 | [AI Customer Support Assistant](01-customer-support/) | `POST /support/reply` | 4001 | Native Gemini SDK (`@google/genai`) | 15 | 6/6 + 2 extra |
| 02 | [AI Interview Feedback System](02-interview-evaluator/) | `POST /interview/evaluate` | 4002 | LangChain `ChatGoogle` + `llm.invoke()` | 47 | 6/6 + bonus + 2 extra |
| 03 | [AI Career Research Assistant](03-career-research/) | `POST /career/analyze` | 4003 | `createAgent()` + Tavily search | 33 | 6/6 + bonus + 2 extra |
| 04 | [AI University Helpdesk Agent](04-university-helpdesk/) | `POST /helpdesk/chat` | 4004 | One custom tool (`tool()` + Zod) | 16 | 6/6 + 2 extra |
| 05 | [AI Smart Expense Assistant](05-expense-assistant/) | `POST /expenses/chat` | 4005 | Four custom tools + bonus write tool | 39 | 7/7 + bonus + 3 extra |
| 06 | [AI Shopping Advisor](06-shopping-advisor/) | `POST /shopping/chat` | 4006 | Custom tools + Tavily + bonus bundle tool | 52 | 7/7 + bonus + 2 extra |

Every acceptance case was run against the real Gemini API (`gemini-3.5-flash-lite`) and, for 03 and 06, the real Tavily API, from Postman on 8 Dec 2026. Each assignment README has a results table with the actual answers, the tool calls from the log, and a link to the screenshot.

## What the live runs found (and what was fixed)

Live runs exposed three model behaviours that offline tests could not. Each was fixed in code, re-run, and both runs are kept in the logs:

| Assignment | Seen in the first live run | Fix |
| --- | --- | --- |
| 03 | One answer kept a literal "N-week" heading and listed only Week 1 | Exact title and week labels in the request, plus a code check for Week 1..N (one retry, then 502) |
| 04 | Wi-Fi question answered correctly but without calling the tool | Prompt requires a lookup for every question; re-run shows the tool returning `found: false` |
| 06 | Online comparison cited "[1]" and "[2]" without URLs | Guard appends the links Tavily actually returned when none are in the answer |

One real upstream failure also occurred: Gemini returned `503 UNAVAILABLE` (high demand) once in 01. The API answered with its generic 502 as designed, and the request succeeded when re-sent. Both screenshots are kept.

## Shared design

- **Validation before any model call.** Zod schemas reject bad input with `400 {"error": "Invalid request", "details": [...]}`; tests prove the model is never called.
- **One response shape.** Success is exactly `{"response": "..."}`. Upstream errors and empty answers are `502` with a generic message; the real reason is logged on the server only.
- **No temperature on Gemini 3.** Clients are created once at startup with default sampling.
- **Tool schemas use `.optional()`, never `.default()`**, which Gemini's function-calling schema handling does not accept reliably.
- **Every model and tool call is logged.** Agent middleware (`createMiddleware` with `wrapModelCall` / `wrapToolCall`) prints each call with arguments, result and timing, tagged with a per-request id from `AsyncLocalStorage`.
- **No stack traces reach the model.** A thrown tool error becomes a short error `ToolMessage`.
- **Critical rules live in code, not only in prompts:**
  - 05: all money maths in JavaScript (integer paise); writes only with `authorizeWrite: true`, at most one per request; amount audit.
  - 03: no roadmap when search failed (502); every roadmap week present.
  - 03 and 06: only URLs Tavily returned survive; retrieved sources are attached.
  - 03 and 06: Tavily reports failures as data (`{"error": ...}`) instead of throwing, so search success is judged from the result content.
  - 06: price, RAM and stock filtering and bundle totals in JavaScript; inclusive `maxPrice`.
- **Offline tests with a fake model.** A scripted LangChain chat model drives the real agents, tools and middleware with no network, so the whole suite runs without keys.

## Running an assignment

Requirements: Node.js 20 or newer, a Gemini API key, and for 03 and 06 a Tavily API key.

```bash
cd week-1/04-university-helpdesk     # any assignment folder
cp .env.example .env                 # fill in the keys; .env is gitignored
npm install
npm test                             # offline, no keys needed
npm start                            # then send requests from requests.http or Postman
```

Each folder has `requests.http` (VS Code REST Client) and `evidence/postman_collection.json` (Postman import) with every request used in the live run.

## Library versions

Checked on npm before starting: express 5.3.0, dotenv 18.0.10, @google/genai 3.7.0, langchain 1.6.10, @langchain/core 1.5.2, @langchain/google 0.2.18, @langchain/tavily 1.2.1, zod 4.6.7. The model id was confirmed with the Gemini `models.list` endpoint for the key used.
