# 03 - AI Career Research Assistant

Week 1 / Assignment 03. `POST /career/analyze` researches current job requirements for a target role and location with Tavily web search, compares them with the student's skills, and returns a learning roadmap written by a Gemini-powered LangChain agent. Grounding is enforced in code, not only in the prompt: no successful search means no roadmap, and links that search did not return are removed.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Stack

| Piece | Version |
| --- | --- |
| Node.js | >= 20 |
| express | ^5.3.0 |
| dotenv | ^18.0.10 |
| langchain (`createAgent`) | ^1.6.10 |
| @langchain/core | ^1.5.2 |
| @langchain/google (`ChatGoogle`) | ^0.2.18 |
| @langchain/tavily (`TavilySearch`) | ^1.2.1 |
| zod | ^4.6.7 |

## Setup and run

```bash
npm install
cp .env.example .env     # then fill in the values
npm start                # http://localhost:4003
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini key (presence checked, never printed) |
| `GEMINI_MODEL` | yes | Model id, e.g. `gemini-3.5-flash-lite` |
| `TAVILY_API_KEY` | yes | Tavily key (presence checked, never printed) |
| `PORT` | no | Defaults to 4003 |
| `SIMULATE_SEARCH_FAILURE` | no | `true` swaps in a search tool that always fails |

The server exits with a clear message if a required variable is missing. Try the requests in `requests.http` (VS Code REST Client).

## Endpoint

`POST /career/analyze` with a JSON body.

| Field | Type | Rules |
| --- | --- | --- |
| `targetRole` | string | required, trimmed, not blank, max 100 |
| `experienceLevel` | string | required, trimmed, not blank, max 50 |
| `location` | string | required, trimmed, not blank, max 100 |
| `currentSkills` | string[] | required; empty array allowed (beginner); max 30 items, each trimmed, not blank, max 60 |
| `weeksAvailable` | integer | optional (bonus), 1 to 12; roadmap length is `weeksAvailable` or 4 |

Example:

```json
{
  "targetRole": "Backend Developer",
  "currentSkills": ["JavaScript", "Node.js", "Express", "MongoDB"],
  "experienceLevel": "Fresher",
  "location": "India",
  "weeksAvailable": 6
}
```

Responses:

| Status | Body |
| --- | --- |
| 200 | `{ "response": "<plain text with sections 1-6>" }` (only the final agent text) |
| 400 | `{ "error": "Invalid request", "details": [{ "field", "message" }] }`, also for malformed JSON. The model is not called. |
| 502 (search failed) | `{ "error": "Market research is unavailable: the web search failed or returned no results, so no roadmap was generated. Please try again later." }` |
| 502 (model failed or empty answer) | `{ "error": "The AI service is unavailable right now. Please try again later." }` or the empty-answer variant. No upstream details are leaked. |

The text has six numbered sections: 1. Current market requirements (from search), 2. Existing strengths, 3. Skill gaps and priorities, 4. N-week learning roadmap, 5. Project recommendations, 6. Sources.

## Architecture

```
src/
  server.js              wiring: ChatGoogle + TavilySearch (or the failure stand-in) created once
  config.js              env loading, presence checks only
  validation.js          Zod schema, 400 payload
  app.js                 Express routes; applies the guards to the agent result
  agent/
    careerAgent.js       createAgent, system prompt, ask(profile) -> { text, toolCalls, evidence }
    toolLogging.js       middleware: logs every model and tool call, records tool results
    requestContext.js    per-request AsyncLocalStorage context
    extractText.js       final AI message text only
    searchEvidence.js    judges search results from tool output (pure)
    guards.js            code-enforced output rules (pure)
```

- Agent: `createAgent` with the Gemini model, one tool (`tavily_search`) and a system prompt that requires search before market claims, treats results as untrusted data, and fixes the six-section format. The user message is the validated profile as a delimited JSON block plus the roadmap length.
- Tool: `TavilySearch({ maxResults: 5, topic: "general", searchDepth: "basic" })`. These options control search behaviour, not the truth of the results.
- Logging middleware: every model call and tool call (name, arguments, result preview, duration) is printed with the `[career]` prefix. A thrown tool error becomes a short ToolMessage, never a stack trace.

### Rules enforced in code (not only in the prompt)

1. No roadmap if search failed. If there was no successful search (no call, every call returned error data, zero results, or the call threw), the model text is discarded and the route returns 502 with the search-failure body. The reason is logged.
2. Only links search returned. Every http(s) URL in the final text is compared (lower-case host, no trailing slash, no fragment) with the URLs from successful search results; others become `[link removed: not returned by search]`. The number removed is logged.
3. Sources fallback. If the text then contains no retrieved URL, up to 5 retrieved URLs are appended under `Sources (retrieved by search):`.

### The Tavily error-as-data trap

`TavilySearch` does not throw on failure. Its internal `_call` catches errors and returns `{ "error": "..." }` as normal tool output (zero results behaves similarly). A check such as "did the tool throw" would treat a failed search as a success and let the model answer from memory. So `src/agent/searchEvidence.js` parses the ToolMessage content and counts a search as successful only when there is no `error` key and `results` is a non-empty array.

### Search failure simulation

With `SIMULATE_SEARCH_FAILURE=true`, `server.js` registers a stand-in tool also named `tavily_search` (schema `{ query: string }`) that returns `{"error":"Simulated search failure (SIMULATE_SEARCH_FAILURE=true)"}`, the same shape real Tavily returns. A startup warning is logged. Restart with the flag, send any valid request, and expect the 502 above.

## Tests

```bash
npm test
```

Offline: a scripted fake chat model plus a fake `tavily_search` tool built with `tool()`. No keys or network needed. Covers validation (including weeksAvailable and skills edge cases, model not called on 400), the successful flow and tool logging, the 6-week prompt, URL stripping, sources fallback, Tavily error-as-data, zero results, thrown tool, no search call (all 502 with model text discarded), model failure and empty answer, plus unit tests for `searchEvidence` and `guards`.

## Acceptance

| Scenario | Expected | Request name (`requests.http`) |
| --- | --- | --- |
| Frontend role, React skills | Frontend-specific roadmap | `frontendReact` |
| Backend role, Node.js skills | Backend-specific roadmap | `backendNode` |
| AI Engineer, no AI skills | Beginner-friendly plan | `aiEngineerBeginner`, `aiEngineerNoSkills` |
| Different target location | Location-relevant research | `locationBengaluru`, `locationBerlin` |
| Search failure | Clear error (502), no roadmap | `searchFailure` (run with `SIMULATE_SEARCH_FAILURE=true`) |
| Missing target role | HTTP 400 | `missingTargetRole` |
| Bonus: weeksAvailable | Roadmap adapts to N weeks | `weeksAvailable6`, `weeksAvailableInvalid` (400) |

## Live results

<!-- LIVE-RESULTS -->

## Evidence

Screenshots of responses are in `evidence/screenshots/` and terminal logs showing actual tool execution are in `evidence/logs/`.
