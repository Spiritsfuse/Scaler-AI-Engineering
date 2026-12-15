# 01 - Memory-Enabled Coding Tutor (Milestone 1 of 3: Array to Map, in-memory)

An Express API for a conversational coding tutor that shows why the application, not the model, must manage conversation history. The same service is built in three stages: stateless (system + current prompt only), one shared JavaScript array (and why that is unsafe), and a `Map` keyed by conversation ID in its own service. Gemini is called through LangChain's `ChatGoogle`. History lives in server memory only (Milestone 1). This folder stands alone; Milestones 2 (React chat UI) and 3 (MongoDB persistence) are separate folders.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [Memory-Enabled Coding Tutor](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/01-memory-enabled-tutor.md)

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Config | dotenv | ^18.0.10 |
| LLM framework | langchain | ^1.6.10 |
| Messages | @langchain/core | ^1.5.2 |
| Gemini chat model | @langchain/google (`ChatGoogle`) | ^0.2.18 |
| Validation | zod | ^4.6.7 |
| Tests | `node:test` + `fetch` (no extra libraries) | built in |

No MongoDB, no React, no memory library: the memory is plain JavaScript. The model is invoked once per request with `model.invoke([...messages])`, where each message is a plain `{ role, content }` object (accepted by LangChain).

## Setup

```bash
cp .env.example .env      # then fill in the values
npm install
npm start                 # http://localhost:4201
npm test                  # offline, no key needed
```

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Your Gemini API key (never commit `.env`) |
| `GEMINI_MODEL` | Model id, e.g. `gemini-3.5-flash-lite` |
| `PORT` | Port (default 4201) |
| `MEMORY_MODE` | Teaching aid: `stateless`, `array` or `map` (default `map`). Selects the stage in one place, `src/services/memoryStage.js`. Use `map` for anything real. |
| `DEBUG_TRACE` | `true` logs the role and the first 80 characters of every message sent to the model. Use synthetic data only. Off by default. |

The server exits with a clear message if the key or model is missing or `MEMORY_MODE` is invalid. The key is never printed. No temperature is set (Gemini 3 default sampling), `maxRetries: 2`.

### Stage trace and live run scripts

```bash
node scripts/stages-demo.mjs   # starts the real server in each MEMORY_MODE (ports 4201, 4211, 4212), prints the messages sent to the model
node scripts/live-run.mjs      # starts/stops/restarts the real server itself (4201) plus a failing instance (4213), writes evidence/live-run.json
node ../../tools/evidence/render.mjs .   # renders screenshots + Postman collection from live-run.json
```

Both scripts make real Gemini calls and need the key in `.env`.

## API contract

### `POST /api/tutor/chat`

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `conversationId` | string | yes | 1-100 characters, only letters, digits, `-` and `_`. Not trimmed (a leading space is invalid) |
| `prompt` | string | yes | trimmed, not empty after trimming, max 4000 characters (stored and sent trimmed) |

```json
{ "conversationId": "chat-1", "prompt": "I am a beginner learning closures. Explain with a small example." }
```

200: `{ "conversationId": "chat-1", "response": "..." }`

### `DELETE /api/tutor/conversations/:id`

Clears one conversation. `204` with no body. An unknown (or already cleared) ID also returns `204`: clearing is idempotent and the end state, "this ID has no history", is the same. An invalid ID is `400`. Reusing the ID starts with an empty history.

### `GET /health` returns `{ "status": "ok" }`.

### Status codes

| Status | When | Body |
| --- | --- | --- |
| 200 | Successful non-empty answer; both messages stored | `{ "conversationId", "response" }` |
| 204 | Conversation cleared (known or unknown ID) | none |
| 400 | Invalid/missing `conversationId` or `prompt`, malformed JSON, non-object body (model never called) | `{ "error": "Invalid request", "details": [{ "field": "prompt", "message": "prompt must not be empty" }] }` |
| 404 | Unknown route | `{ "error": "Route not found" }` |
| 413 | Body larger than 50 kb | `{ "error": "Request body is too large" }` |
| 502 | Provider failure | `{ "error": "The AI service is unavailable right now. Please try again later." }` |
| 502 | Empty (or whitespace/thought-only) answer | `{ "error": "The AI service returned an empty answer. Please try again." }` |

Upstream error text is never sent to clients; the first line only is logged with a `[tutor]` prefix.

## What the model does vs what JavaScript enforces

| Model (Gemini) | JavaScript (code) |
| --- | --- |
| Writes the tutoring answer and resolves "the previous example" from the messages it is given | Validates ID and prompt before any model call (400) |
| Says it has no earlier context when the history is empty (asked to by the system prompt) | Decides WHICH messages the model sees: system, only this ID's history, current prompt once |
| | Stores both messages only after a successful non-empty answer; failures leave history unchanged (502) |
| | Isolation, clear, copy semantics, memory lifetime |

The model has no memory of its own. Whatever it "remembers" is exactly the messages the code puts in the request.

## Design notes

- **Layers.** `routes/tutorRoutes.js` maps URLs, `controllers/tutorController.js` validates and maps errors to HTTP, `services/tutorService.js` runs one turn (read history, call model, store), `services/*` hold the three memory stages, `prompts/tutorPrompt.js` holds the system prompt and message builders. `createApp({ model, memory, logger })` takes the model and the memory stage by injection, so tests use a fake model and a fresh memory.
- **Three stages, one interface** (`history(id)`, `remember(id, prompt, answer)`, `clear(id)`):
  1. `statelessTutor`: `history` is always `[]`. The model sees only system + current prompt.
  2. `arrayHistory`: ONE module-level array, the id is ignored. Every conversation reads and writes the same list. Clearing "one" conversation clears everyone's. This stage is unsafe on purpose.
  3. `conversationMemory`: a `Map` keyed by ID, created per instance (no module-level state). `history` returns a copy and returns `[]` for an unseen ID without creating an entry; `remember` appends a user then an assistant message; `clear` deletes the key; `has` and `size` are available.
- **Message order.** `[system, ...history, current prompt]`. The current prompt is NOT in the stored history while the model runs; it is stored together with the answer only after success, so it appears exactly once in the model input.
- **Roles.** The assistant answer is stored with role `assistant` (the StudyPilot starter stored it as `system`, which tells the model the wrong thing about who said it).
- **Copy semantics.** `history()` returns a new array, so a caller (or a model wrapper) that mutates the array it received cannot corrupt the stored conversation. `remember` replaces the stored array instead of mutating a shared one. Tested.
- **Text extraction.** `src/extractText.js` joins text parts and skips `thought` parts; only visible text is stored.
- **MEMORY_MODE.** The switch exists only so the real server can be run in each stage for the trace. It is read in `src/server.js` and resolved in `src/services/memoryStage.js`; nothing else knows about modes.

## Why it is built this way (the brief's step 6)

- **ID partitioning is not authentication.** The conversation ID is a label chosen by the client. Anyone who guesses or reuses `chat-a` reads, extends or clears that conversation; there is no user, session or ownership check. It separates histories for a single-user classroom app, it does not protect them. Real use needs authentication and an owner stored with each conversation (Milestone 3 territory).
- **Memory is lost on restart.** The `Map` lives in the process heap. Stopping or crashing the process (or deploying a new version) discards every history, and two replicas would each have a different Map. Live scenario 13 shows a restart making the model forget. Persistence needs a database (Milestone 3).
- **The array grows without bound.** Nothing ever removes entries from the shared array, and each turn resends the whole list, so memory use, request size, latency and token cost all rise forever. The Map has the same per-conversation growth (history is never trimmed; sliding window or summaries are a later topic) and also never evicts abandoned IDs.
- **Concurrency.** There is no locking. Two simultaneous turns on the same ID both read the same history, both call the model (neither sees the other), and each then appends its own user/assistant pair. Each pair is appended in one synchronous call, so a pair is never split, but pairs can land in completion order rather than request order, and the model answered one of them without the other's context. This is acceptable for a single-user classroom app. Serialising turns per ID (a per-ID queue or lock) or a database transaction would fix it.
- **No cross-conversation history.** In map mode the only history a request can see is that of its own ID.

## Tests

```bash
npm test
```

Offline, no key, no network: real Express app on a random port, driven with `fetch`, with a fake model that records a deep copy of every messages array it receives. **44 tests, all passing** (`# tests 44, # pass 44, # fail 0`). They cover:

- Memory service (bonus, dependency-free unit tests): unseen ID, roles and order, copy semantics, isolation, clear, clear of unknown ID, per-instance state, `__proto__` / `constructor` as plain keys, the stateless stage, the array stage's leak and global clear, stage selection.
- Config and trace: defaults, `MEMORY_MODE` and `DEBUG_TRACE` parsing, invalid values, trace shows role and at most 80 characters.
- Validation (13 invalid bodies, the model is never called): missing/empty/numeric/spaced/slashed/unicode/101-character `conversationId`, missing/empty/whitespace/non-string/4001-character `prompt`, array body, malformed JSON (400), oversized body (413), unknown route (404), boundary IDs of 1 and 100 characters, invalid ID on DELETE.
- Message assembly: first turn, exact order system / history / current prompt, current prompt exactly once, single system message, plain role/content objects, hostile mutation by the model, thought parts ignored.
- Isolation and clear: A never sees B's messages, clear A leaves B intact, unknown ID gives 204, restart (fresh app) gives empty history.
- Failure: provider throws gives 502 with no leaked text and first-line-only logging, the next turn contains no phantom messages; empty / whitespace / thought-only answers give 502 and nothing is stored.
- Teaching stages through the real route: stateless has no context; array leaks B into A and a clear wipes everyone.

## Acceptance tests

Run `requests.http` with the VS Code REST Client extension (`npm start` first).

| Scenario | Expected behaviour | Request name(s) |
| --- | --- | --- |
| Chat A: JavaScript, then ask which language | Recalls JavaScript | `aState`, `aRecall` |
| Chat B: Python, then ask which language | Recalls Python, not A's | `bState`, `bRecall` |
| Simplify the previous example | Uses previous assistant message | `explainClosures`, `simplifyPrevious` |
| Clear chat A | Next A request has empty history | `clearA`, `aAfterClear` |
| Chat B after clearing A | B unaffected | `bAfterClear` |
| Restart backend | Map histories disappear | `afterRestart` |
| Missing ID / empty prompt / bad ID | 400 | `missingId`, `emptyPrompt`, `badId` |
| Model failure | History unchanged | `modelFailure` (instance with an invalid key) |

## Stage trace: what the model sees at each stage

Full output: [`evidence/logs/stages-trace.log`](evidence/logs/stages-trace.log). The real server was run in each `MEMORY_MODE` with `DEBUG_TRACE=true`; each line below is the message list the server really sent to Gemini (role + first 80 characters). Synthetic data only.

**Stage 1, stateless.** Follow-up "Explain the previous example again, but simpler." was sent with `model input: 2 message(s)` (system + current prompt). The model answered: "We have not talked yet in this conversation, so I do not have a previous example to explain!" So the follow-up fails.

**Stage 2, one shared array.** Chat A says JavaScript, chat B says Python, then chat A asks which language:

```
model input: 6 message(s)
  1. system: "You are a patient coding tutor for beginners. ..."
  2. user: "My preferred language is JavaScript. ..."      <- chat A
  3. assistant: "Understood, we will use JavaScript ..."
  4. user: "My preferred language is Python. ..."          <- chat B leaked into chat A
  5. assistant: "Got it, we will switch to using Python ..."
  6. user: "Which language did I say is my preferred one? ..."
```
The model answered "You said your preferred language is Python." for chat A: wrong, and B's data leaked.

**Stage 3, Map.** The same three requests: chat B's request has `2 message(s)` (no JavaScript), and chat A's final request has `4 message(s)` (system, A's first prompt, A's answer, the current question) and the answer is "You said your preferred language is JavaScript."

## Live results

Real Gemini (`gemini-3.5-flash-lite`) through LangChain, map mode, `DEBUG_TRACE=true`, server started and stopped by `scripts/live-run.mjs`. The screenshots are renders of the captured request/response data (`tools/evidence/render.mjs`), not Postman window grabs (Postman is not installed here); the Postman collection is generated from the same data. Each screenshot also shows the model input trace. Data: [`evidence/live-run.json`](evidence/live-run.json), log: [`evidence/logs/live-run.log`](evidence/logs/live-run.log).

| # | Scenario | Status | What actually happened | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Chat A: "My preferred language is JavaScript" | 200 | "Got it, we will use JavaScript for our examples!" | Pass | [01](evidence/screenshots/01-chat-a-state-preference-javascript.png) |
| 2 | Chat A: which language? | 200 | "You said your preferred language is JavaScript." (4 messages sent) | Pass | [02](evidence/screenshots/02-chat-a-which-language.png) |
| 3 | Chat B: Python | 200 | "Got it, we will use Python for our coding practice!" (2 messages sent, no A data) | Pass | [03](evidence/screenshots/03-chat-b-state-preference-python.png) |
| 4 | Chat B: which language? | 200 | "You said your preferred language is Python." | Pass | [04](evidence/screenshots/04-chat-b-which-language.png) |
| 5 | Chat C: explain closures | 200 | Closure explanation with a counter-style example (one retry after a quota 502, see below) | Pass | [05](evidence/screenshots/05-chat-c-explain-closures.png) |
| 6 | Chat C: "Simplify the previous example." | 200 | "Here is an even simpler example: function outer() { let message = "Hi"; ..." Trace shows 4 messages including the previous assistant answer | Pass | [06](evidence/screenshots/06-chat-c-simplify-the-previous-example.png) |
| 7 | Clear chat A | 204 | Empty body | Pass | [07](evidence/screenshots/07-clear-chat-a.png) |
| 8 | Chat A after clear: which language? | 200 | Trace: 2 messages (system + prompt). Model: "You did not mention a preferred programming language in our conversation yet." | Pass | [08](evidence/screenshots/08-chat-a-after-clear-which-language.png) |
| 9 | Chat B after clearing A | 200 | Trace: 6 messages (B's history intact). "You said your preferred language is Python." | Pass | [09](evidence/screenshots/09-chat-b-after-clearing-a-which-language.png) |
| 10 | Missing `conversationId` | 400 | `conversationId is required`, no model call | Pass | [10](evidence/screenshots/10-validation-missing-conversationid.png) |
| 11 | Whitespace-only prompt | 400 | `prompt must not be empty` | Pass | [11](evidence/screenshots/11-validation-empty-prompt.png) |
| 12 | ID `chat/../1 !` | 400 | `conversationId may only contain letters, digits, hyphens and underscores` | Pass | [12](evidence/screenshots/12-validation-bad-id-characters.png) |
| 13 | After backend stop + start: B asks which language | 200 | Trace: 2 messages. "You did not mention your preferred programming language in our conversation yet." | Pass | [13](evidence/screenshots/13-after-backend-restart-chat-b-asks-which-language.png) |
| 14 | Model failure, turn 1 (second instance, invalid key) | 502 | Generic error body; server log: `API key not valid` (first line only) | Pass | [14](evidence/screenshots/14-model-failure-invalid-key-turn-1.png) |
| 15 | Model failure, turn 2, same ID | 502 | Trace of the model input for turn 2: only system + current prompt. Turn 1's prompt is not there, so the failed turn stored nothing | Pass | [15](evidence/screenshots/15-model-failure-turn-2-proves-history-unchanged.png) |

Notes on honesty:
- The current prompt appears exactly once in every trace (for example scenario 2: system, A prompt 1, assistant answer, A prompt 2).
- Gemini's free-tier quota is shared on this machine. In an earlier run steps 9 and 13 returned a real 502 (quota exceeded), which the server handled as designed. The final run's script retries a 502 once after 45 s for non-failure scenarios; scenario 5 needed that retry (recorded in its screenshot note and in the log). Both runs are kept in the log, with the notes at the top. An earlier attempt whose failure instance collided with another process on port 4202 was discarded because its failure steps were invalid; the script now verifies its own child's "listening" line and uses port 4213.
- The model's wording varies between runs. The evidence is the message list the server sent, not the wording.
- The failure scenario proves "history unchanged" through the trace of the next request on the same instance, not through a debug endpoint (none exists). A precise success-after-failure check (3rd turn contains turns 1 and 3 only) is in the offline tests.

## Evidence

- [`evidence/logs/stages-trace.log`](evidence/logs/stages-trace.log): the three stages, messages sent to the model
- [`evidence/logs/live-run.log`](evidence/logs/live-run.log): script output and server console of the live runs
- [`evidence/live-run.json`](evidence/live-run.json): captured requests and responses
- [`evidence/screenshots/`](evidence/screenshots/): one render per live request/response (with the model input trace)
- [`evidence/postman_collection.json`](evidence/postman_collection.json), [`requests.http`](requests.http)

No database is used, so there is no database evidence; the stage trace takes its place.

## Limitations

- RAM only: restart loses everything; not shared between instances.
- No authentication or authorization: the ID is a label, not a secret.
- No locking: concurrent turns on one ID can interleave.
- History is never trimmed or summarised: context and cost grow with every turn; abandoned IDs are never evicted. The prompt is capped at 4000 characters but the history is not.
- Clearing an unknown ID returns 204 (idempotent), so the endpoint cannot be used to discover which IDs exist.
- `MEMORY_MODE=array|stateless` and `DEBUG_TRACE` are teaching aids. Do not use them in production, and do not trace real conversations.
