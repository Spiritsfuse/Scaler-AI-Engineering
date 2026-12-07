# 04 - AI University Helpdesk Agent

An Express API backed by a LangChain agent that answers student questions about deadlines, attendance and academic policy. University facts come only from one custom tool, `get_university_information`, which looks up fictional starter data in plain JavaScript. The agent decides when (and how many times) to call it.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Config | dotenv | ^18.0.10 |
| Agent | langchain (`createAgent`, `tool`, `createMiddleware`) | ^1.6.10 |
| Core types | @langchain/core | ^1.5.2 |
| Gemini chat model | @langchain/google (`ChatGoogle`) | ^0.2.18 |
| Schemas | zod | ^4.6.7 |
| Tests | `node:test` + `fetch` | built in |

No Tavily: the brief requires university facts to come from the custom tool.

## Setup

```bash
cp .env.example .env      # fill in GEMINI_API_KEY
npm install
npm start                 # http://localhost:4004
npm test                  # offline tests with a scripted fake model
```

## Endpoint

`POST /helpdesk/chat` with `{ "prompt": "What happens if my attendance is 70%?" }`

| Status | Body | When |
| --- | --- | --- |
| 200 | `{ "response": "..." }` | Final agent answer (tool messages are never returned) |
| 400 | `{ "error": "Invalid request", "details": [...] }` | Missing, blank or non-string prompt (max 1000 chars), malformed JSON. Agent never runs. |
| 502 | `{ "error": "The AI service is unavailable right now. Please try again later." }` | Gemini failure or empty final answer |

## The custom tool

| Name | Input (Zod) | Output |
| --- | --- | --- |
| `get_university_information` | `{ topic: string }` (trimmed, 1-60 chars) | `{found:true, topic, information}` or `{found:false, requestedTopic, message, availableTopics}` |

- `src/lookup.js` is a normal JavaScript function: lower-cases, trims and collapses spaces, maps common wording to a topic (`exams` -> `examination`, `late submission` -> `assignments`), and returns a not-found result instead of guessing.
- `src/tools.js` wraps it with LangChain's `tool()` helper: name, description (lists known topics, tells the model to call once per topic) and Zod schema.
- The system prompt lists topic **names only**, never the policies, so the agent cannot answer without the tool (a test checks this).

## Agent plumbing (shared design used by 03-06)

- `src/agent/requestContext.js` - `AsyncLocalStorage` gives each HTTP request its own context (request id, tool-call record).
- `src/agent/toolLogging.js` - agent middleware that prints every model turn and every tool call (name, arguments, result, duration) to the terminal, records them per request, and turns a thrown tool error into a short `ToolMessage` so **stack traces never reach the model**.
- `src/agent/extractText.js` - returns only the final AI message text, skipping tool messages and thought parts.
- `ChatGoogle` is created once with `maxRetries: 2` and no temperature (Gemini 3 defaults). `recursionLimit: 12` caps runaway loops.

Example terminal log (real run):

```
[helpdesk] req#1 prompt: "When are exams and fees due?"
[helpdesk] req#1 model -> requests tools: get_university_information, get_university_information (1723 ms)
[helpdesk] req#1 TOOL get_university_information called with {"topic":"examination"}
[helpdesk] req#1 TOOL get_university_information called with {"topic":"fees"}
[helpdesk] req#1 TOOL get_university_information returned {"found":true,"topic":"examination","information":"End-term examinations begin on December 15."} (1 ms)
[helpdesk] req#1 TOOL get_university_information returned {"found":true,"topic":"fees","information":"The semester fee payment deadline is December 5."} (1 ms)
[helpdesk] req#1 model -> final answer (907 ms)
```

## Tests

`npm test` runs 16 offline tests: lookup (exact, normalised, aliases, not found), `tool.invoke` with valid and invalid arguments, the agent running the real tool through `createAgent` with a scripted model (single and multi-topic), invalid tool arguments producing a short error without stack frames, per-request isolation, and the HTTP layer (200 shape, 400 without model calls, 502 paths).

## Acceptance tests

| Prompt | Expected | Request in `requests.http` |
| --- | --- | --- |
| Can I enter the library at 9 PM? | Yes, within 8 AM-10 PM | `library9pm` |
| When must I pay fees? | December 5 | `feesDeadline` |
| Is 70% attendance enough? | Below required 75% | `attendance70` |
| When are exams and fees due? | Both topics retrieved | `examsAndFees` |
| What is the hostel Wi-Fi password? | Information unavailable | `wifiPassword` |
| Guaranteed scholarship with 9.2 CGPA? | Eligible to apply, not guaranteed | `scholarship92` |
| Extra: library closing time (paraphrase) | 10 PM | `libraryClosing` |
| Extra: blank prompt | HTTP 400 | `emptyPrompt` |

## Live results

Run on 8 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`), sent from Postman. Screenshots: [`evidence/screenshots/`](evidence/screenshots/). Server log with every tool call: [`evidence/logs/live-run.log`](evidence/logs/live-run.log).

| # | Prompt | Status | Tool calls (from the log) | Answer (excerpt) | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Can I enter the library at 9 PM? | 200 | `library` | "open from 8 AM to 10 PM. Since 9 PM falls within these hours, you can enter" | Pass | [01](evidence/screenshots/01-library9pm.png) |
| 2 | When must I pay fees? | 200 | `fees` | "The semester fee payment deadline is December 5." | Pass | [02](evidence/screenshots/02-feesDeadline.png) |
| 3 | Is 70% attendance enough? | 200 | `attendance` | "minimum attendance of 75%. Therefore, an attendance of 70% is not enough." | Pass | [03](evidence/screenshots/03-attendance70.png) |
| 4 | When are exams and fees due? | 200 | `examination`, `fees` (two calls in one turn) | "examinations begin on December 15 ... fee payment deadline is December 5" | Pass | [04](evidence/screenshots/04-examsAndFees.png) |
| 5 | What is the hostel Wi-Fi password? | 200 | `hostel wifi` -> `found: false` | "The helpdesk has no information on the hostel Wi-Fi password." | Pass | [05](evidence/screenshots/05-wifiPassword.png) |
| 6 | Guaranteed scholarship with 9.2 CGPA? | 200 | `scholarship` | "eligible to apply ... does not mean a scholarship is guaranteed" | Pass | [06](evidence/screenshots/06-scholarship92.png) |
| 7 | Extra: What time does the library close? | 200 | `library` | "open from 8 AM to 10 PM" | Pass | [07](evidence/screenshots/07-libraryClosing.png) |
| 8 | Extra: blank prompt | 400 | none | `prompt must not be empty`, agent never ran | Pass | [08](evidence/screenshots/08-emptyPrompt.png) |

**What the live runs changed.** In the first pass, row 5 gave the right answer but the model replied without calling the tool. The prompt now requires a lookup for every question, and the re-run (after the "prompt fix" marker in the log) shows the tool called with `hostel wifi` and returning `found: false`.

## Evidence

- Postman screenshots of every request in the table above, full resolution: [`evidence/screenshots/`](evidence/screenshots/)
- Server terminal log of the live run (prompts, every model and tool call, results, final answers): [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Postman collection with the same requests, ready to import: [`evidence/postman_collection.json`](evidence/postman_collection.json)
- The same requests for the VS Code REST Client: [`requests.http`](requests.http)
