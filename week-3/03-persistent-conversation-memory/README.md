# 03 - Persistent AI Conversation History (Milestone 3 of 3: MongoDB-backed memory)

A coding-tutor API whose conversation memory lives in MongoDB instead of RAM. `POST /api/tutor/chat` reads the stored history of one conversation ID, sends system prompt + history + the current prompt to Gemini through LangChain's `ChatGoogle`, and then stores the successful user/assistant pair. Two small read endpoints, `GET /api/conversations` and `GET /api/conversations/:id/messages`, reopen a conversation by ID without calling the model. History therefore survives a backend restart.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [Persistent AI Conversation History](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/03-persistent-conversation-memory.md)

## Where this fits in Week 3

- The **Array and Map versions** of the tutor (Milestone 1) live in the milestone-1 folder (`../01-memory-enabled-tutor/`). **This folder replaces the Map with MongoDB.** It is a standalone project: it contains its own tutor backend with the `POST /api/tutor/chat` contract of the Week 3 brief 01 (ID validation 1-100 `[A-Za-z0-9_-]`, non-empty prompt, 400 / 502, order system + history + current prompt), so it can be run and graded without the other folders.
- The React chat UI (Milestone 2) is built separately. The brief's optional bonus (wire the history GET routes into the React chat list) is **intentionally out of scope** here; no client is included.
- Because the Map is gone, the Map-only tests are not carried over. The tests here run against a real MongoDB (see Tests).

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Database | MongoDB 8 via mongoose | ^8.9 (installed 8.x) |
| Config | dotenv | ^18.0.10 |
| LLM framework | langchain, @langchain/core | ^1.6.10, ^1.5.2 |
| Gemini chat model | @langchain/google (`ChatGoogle`, `gemini-3.5-flash-lite`, `maxRetries: 2`) | ^0.2.18 |
| Validation | zod | ^4.6.7 |
| Tests | `node:test` + `fetch` + real MongoDB + fake model | built in |

## Setup

```bash
cp .env.example .env      # fill in GEMINI_API_KEY and MONGO_URI
npm install
npm start                 # http://localhost:4203
```

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key (never commit `.env`) |
| `GEMINI_MODEL` | e.g. `gemini-3.5-flash-lite` |
| `PORT` | default 4203 |
| `MONGO_URI` | MongoDB connection string including the database name, e.g. `mongodb://127.0.0.1:27017/w3_03_persistent_memory` |

The server exits at startup with a clear message if a variable is missing or MongoDB is unreachable (3 s server-selection timeout). Indexes are built at startup. The live run in this README used a **local `mongod` (not Atlas)** on port 27116; to use Atlas, put the Atlas connection string (with a dedicated database name) in `MONGO_URI`. Use synthetic data only.

Other scripts: `node scripts/live-run.mjs <phase>` (live scenarios), `node scripts/db-evidence.mjs "<label>"` (print counts and documents), `node scripts/show-history.mjs <id>` (history transformation, see below).

## API contract

### `POST /api/tutor/chat`

| Field | Type | Rules |
| --- | --- | --- |
| `conversationId` | string | required, 1-100 letters, digits, `-` or `_` |
| `prompt` | string | required, trimmed, not blank, max 4000 characters |

200: `{ "conversationId": "demo-chat-1", "response": "Your preferred language is JavaScript." }`

### `GET /api/conversations`

200: `[{ "id": "demo-chat-2", "title": "What is my preferred language?", "updatedAt": "2026-12-15T07:21:55.987Z" }, ...]`, most recently updated first, `[]` when empty.

### `GET /api/conversations/:id/messages`

200: `{ "conversationId": "demo-chat-1", "messages": [{ "role": "user", "content": "..." }, { "role": "assistant", "content": "..." }] }` in chronological order. Only `role` and `content` are returned.

### Status codes

| Status | When | Body |
| --- | --- | --- |
| 200 | Success | see above |
| 400 | Bad ID or prompt, malformed JSON, bad ID in the GET route (the model is never called, nothing is written) | `{ "error": "Invalid request", "details": [{ "field": "prompt", "message": "prompt must not be empty" }] }` |
| 404 | Unknown conversation on the messages route, or unknown route | `{ "error": "Conversation not found" }` / `{ "error": "Route not found" }` |
| 413 | Body larger than 50 kb | `{ "error": "Request body is too large" }` |
| 502 | Provider failure or empty model answer (nothing is written) | `{ "error": "The AI service is unavailable right now. Please try again later." }` |
| 500 | Database failure (history read or write) | `{ "error": "Internal server error" }` |

Provider errors (502) and database errors (500) are distinct classes: only a failure of `model.invoke` or an empty answer becomes a `ProviderError`; anything else is treated as internal/database. Upstream and driver error text is never sent to clients; only its first line is logged.

## What the model does vs what JavaScript/MongoDB enforces

| Concern | Enforced by |
| --- | --- |
| Using earlier turns to answer follow-ups | The model, but only because code puts the history in the request. The model has no memory of its own. |
| ID and prompt validation, 400s | zod in code, before any DB read or model call |
| Which messages belong to which conversation | MongoDB query `{ conversationId }` (a string reference, not an enforced foreign key) |
| Chronological order, deterministic ties | `sort({ createdAt: 1, _id: 1 })` backed by the compound index |
| Title kept after the first turn | `$setOnInsert` in the upsert |
| Nothing stored on a failed or empty answer | Code order: the write happens only after a non-empty answer |
| Current prompt appears exactly once | `buildMessages(history, prompt)`; the prompt is not stored until the turn succeeds |
| Untrusted text | The system prompt says conversation text is student data; this reduces but cannot remove injection risk |

## Data model

| Collection | Fields |
| --- | --- |
| `conversations` | `_id` (String, the conversation ID), `title` (first prompt truncated to 100 characters), `createdAt`, `updatedAt` |
| `messages` | `_id` (ObjectId), `conversationId` (String reference), `role` (`user` or `assistant`), `content`, `createdAt`, `updatedAt` |

Indexes: `messages` has the compound index `{ conversationId: 1, createdAt: 1, _id: 1 }` (see [`evidence/logs/indexes.log`](evidence/logs/indexes.log)); `conversations` has `{ updatedAt: -1 }` for the list route. Schemas set `bufferCommands: false` so a closed or unreachable database fails fast instead of hanging.

## How history is retrieved and transformed into model messages

`src/services/history.js` contains the whole read path and a helper, `inspectHistory(id, nextPrompt)`, that exposes each step. `node scripts/show-history.mjs demo-chat-1` prints it (full output in [`evidence/logs/history-transform.log`](evidence/logs/history-transform.log)).

1. Query only this conversation, oldest first, as plain objects: `Message.find({ conversationId }).sort({ createdAt: 1, _id: 1 }).select("role content").lean()`. `_id` is the tie-breaker when two messages share a timestamp.
2. Map each row to `{ role, content }` (`toHistoryEntry`), dropping `_id`, `conversationId` and timestamps.
3. `buildMessages` in `src/prompts/tutor.js` turns that into LangChain messages: `SystemMessage`, then `HumanMessage`/`AIMessage` per entry (`user` -> human, `assistant` -> ai), then the current prompt as the last `HumanMessage`.

Before (one stored document, from the live database):

```json
{ "_id": "6b20ea8f33fb43199d169768", "conversationId": "demo-chat-1", "role": "assistant",
  "content": "Your preferred language is JavaScript.",
  "createdAt": "2026-12-15T07:21:51.262Z", "updatedAt": "2026-12-15T07:21:51.262Z" }
```

After (what the model receives for the next turn, abbreviated):

```json
[
  { "type": "system", "content": "You are a friendly, concise coding tutor for beginners. ..." },
  { "type": "human",  "content": "My preferred language is JavaScript. Please remember it." },
  { "type": "ai",     "content": "Got it! I have remembered that your preferred language is JavaScript. ..." },
  { "type": "human",  "content": "What is my preferred language?" },
  { "type": "ai",     "content": "Your preferred language is JavaScript." },
  { "type": "human",  "content": "<the new prompt>" }
]
```

## Writing a successful turn

`recordTurn` (in `src/services/conversationStore.js`) runs only after the model returned non-empty text, and the controller awaits it before responding:

1. Upsert the conversation: `updateOne({ _id }, { $setOnInsert: { title, createdAt }, $set: { updatedAt } }, { upsert: true })`. Title and `createdAt` are written only on insert, so the first title is retained; `updatedAt` moves on every turn.
2. `Message.insertMany([user, assistant], { ordered: true })`. The assistant message gets an ObjectId generated after the user's and `createdAt` one millisecond later, so order stays deterministic even if timestamps were equal.

### What happens if a write fails midway

This is **not atomic**. A standalone `mongod` has no multi-document transactions, and none are used. The steps are separate operations, so:

- If step 1 fails: nothing is stored; the client gets 500 and can retry.
- If step 1 succeeds and step 2 fails (database dies in between): the conversation exists (visible in the list) with zero messages, or, if the ordered insert stopped after the first document, with only the user message. The client gets 500, not a success. A retry stores a new pair; a leftover user message from the failed attempt then stays in the history. This case is covered by a test (`mid-write failure`), and the code does not try to repair it.
- A replica set with a transaction (or a single document per turn) would make the pair atomic. That is not implemented.

## Design notes

- Layout: `models/` (schemas), `services/` (history, store, chat turn), `prompts/` (system prompt, message assembly), `controllers/`, `routes/`, `validation.js`, `errors.js`, `app.js` (`createApp({ model })` with an injected model, as in Week 1), `db.js`, `server.js`.
- Error mapping lives in one Express error handler; controllers just throw typed errors.
- `createApp` expects an already-connected Mongoose default connection, so tests use a real database and a fake model.
- The read routes never touch the model.

## Tests

```bash
npm test      # 40 tests, about 2 s
```

Offline: no Gemini key or network. They need a MongoDB (local `mongod` on 27017, `docker run -p 27017:27017 mongo:8`, or set `MONGO_URI_TEST`). Each test file uses its own unique temporary database `w3_03_test_<timestamp>_<random>` and drops it afterwards; unreachable MongoDB fails with "start mongod or set MONGO_URI_TEST". A fake model records every `invoke` input.

Last result: `# tests 40`, `# pass 40`, `# fail 0`.

Covered (`tests/api.test.js`, `tests/history.test.js`, `tests/dbFailure.test.js`):

- Fresh ID gives one conversation and two messages (user first); second turn gives four messages, same metadata, unchanged title, later `updatedAt`; 100-character title truncation.
- Stored history reaches the model in order (system, history, current prompt once); first call has no history; a different ID sees none of another conversation; a second app instance over the same database sees the history (restart).
- 11 validation cases (missing/empty/invalid/101-character ID, missing/empty/whitespace/non-string/oversized prompt) each return 400 with no model call and no write; 100-character ID accepted; malformed JSON 400; unknown route 404; oversized body 413.
- Provider throws: 502, no upstream text leaked, nothing written (also on a later turn: stored data and `updatedAt` unchanged). Empty answers (blank, thought-only parts): 502, nothing written. Thought parts skipped.
- List order (latest updated first, only `id`, `title`, `updatedAt`, no model call), empty list, message read (ordered, role/content only, no model call), 404 unknown, 400 bad ID, metadata-only conversation reads as an empty list.
- Ordering with identical `createdAt`: messages inserted out of order are returned by `_id`; assistant `_id` sorts after user `_id` in one turn.
- `inspectHistory` helper, `makeTitle`, upsert keeps title and `createdAt`, simulated mid-write failure leaves metadata and no messages.
- Compound index exists (`Message.collection.indexes()`); conversation `_id` is a string.
- Database failure: after the Mongoose connection is closed, chat, list and messages return 500 `{ "error": "Internal server error" }`, the model is not called (history read fails first), `/health` stays 200.

## Acceptance tests

Run the requests in [`requests.http`](requests.http) with the VS Code REST Client, or import the generated [Postman collection](evidence/postman_collection.json).

| Brief scenario | Expected | Request name |
| --- | --- | --- |
| Fresh ID, successful first turn | 1 conversation, 2 messages | `freshFirstTurn` |
| Second turn with same ID | same metadata, 4 messages | `secondTurn` |
| Restart backend and reuse ID | stored history informs the answer | `afterRestart` |
| Send a different ID | no messages from the first conversation | `differentId`, `secondConversation` |
| List conversations | titles, latest activity first | `listConversations` |
| Read existing / unknown conversation | ordered messages / 404 | `readMessages`, `unknownConversation` |
| Invalid ID / empty prompt | 400 | `invalidIdGet`, `invalidIdPost`, `emptyPrompt` |
| Provider failure | no new turn written | `providerFailure` |
| Database unavailable | controlled 500, no false success | `databaseDown` |

## Live results

Run on 15 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`, `maxRetries: 2`) and a private local `mongod` (port 27116, database `w3_03_persistent_memory`, started empty). Scenarios were run by `scripts/live-run.mjs` in phases, with the backend restarted, a second server started and `mongod` stopped between phases.

The images in [`evidence/screenshots/`](evidence/screenshots/) are **renders of the captured request/response data**, generated by `tools/evidence/render.mjs` from `evidence/live-run.json`. They are not Postman window grabs (Postman is not installed here); the numbers and bodies are the real captured values.

| # | Scenario | Status | What actually happened | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Fresh ID first turn (`demo-chat-1`: "My preferred language is JavaScript. Please remember it.") | 200 (1575 ms) | "Got it! I have remembered that your preferred language is JavaScript." DB: 1 conversation, 2 messages | Pass | [01](evidence/screenshots/01-fresh-id-first-turn.png) |
| 2 | Second turn, same ID | 200 (1100 ms) | Closure example in JavaScript, from the stored context. DB: 1 conversation, 4 messages | Pass | [02](evidence/screenshots/02-second-turn-same-id.png) |
| 3 | After backend restart, same ID: "What is my preferred language?" | 200 (1441 ms) | "Your preferred language is JavaScript." (process was killed and started again; log `server RESTART`) | Pass | [03](evidence/screenshots/03-after-backend-restart-same-id.png) |
| 4 | Different ID `demo-chat-2`, same question | 200 (876 ms) | "You have not told me your preferred language yet!" | Pass | [04](evidence/screenshots/04-different-id-has-no-context.png) |
| 5 | `demo-chat-2` says Python | 200 (816 ms) | "Your preferred language is Python!" (not JavaScript) | Pass | [05](evidence/screenshots/05-second-conversation-own-context.png) |
| 6 | List conversations | 200 (6 ms) | `demo-chat-2` first, then `demo-chat-1`; titles are the first prompts | Pass | [06](evidence/screenshots/06-list-conversations.png) |
| 7 | Read messages of `demo-chat-1` | 200 (7 ms) | 6 messages, chronological, user/assistant alternating | Pass | [07](evidence/screenshots/07-read-messages-of-an-existing-conversation.png) |
| 8 | Unknown conversation | 404 (4 ms) | `Conversation not found` | Pass | [08](evidence/screenshots/08-unknown-conversation.png) |
| 9 | Invalid ID on GET (`bad.id!`) | 400 | validation details | Pass | [09](evidence/screenshots/09-invalid-id-on-get.png) |
| 10 | Invalid ID on POST (`bad id!`) | 400 | counts unchanged (2 conversations, 10 messages) | Pass | [10](evidence/screenshots/10-invalid-id-on-post.png) |
| 11 | Empty prompt | 400 | `prompt must not be empty`; counts unchanged | Pass | [11](evidence/screenshots/11-empty-prompt.png) |
| 12 | Provider failure: second server on 4204 with `GEMINI_API_KEY=invalid-key-for-failure-demo` | 502 (427 ms) | Gemini rejected the key; DB counts before and after both 2 / 10 | Pass | [12](evidence/screenshots/12-provider-failure-invalid-key.png) |
| 13 | Database unavailable: chat (mongod stopped, server up) | 500 (3045 ms) | `{"error":"Internal server error"}`; server log `ECONNREFUSED 127.0.0.1:27116`; no success reported | Pass | [13](evidence/screenshots/13-database-unavailable-chat.png) |
| 14 | Database unavailable: list | 500 (3011 ms) | same controlled 500 | Pass | [14](evidence/screenshots/14-database-unavailable-list.png) |
| 15 | Database unavailable: `/health` | 200 (2 ms) | the process stays alive (health does not touch the DB) | Pass | [15](evidence/screenshots/15-database-unavailable-health-still-ok.png) |
| 16 | Recovery: mongod restarted on the same data dir, server NOT restarted: read `demo-chat-1` | 200 (39 ms) | data survived, same 6 messages | Pass | [16](evidence/screenshots/16-recovery-after-mongod-restart-read.png) |
| 17 | Recovery: chat | 200 (1079 ms) | "You prefer the JavaScript language." DB: 12 messages | Pass | [17](evidence/screenshots/17-recovery-after-mongod-restart-chat.png) |

Honest notes on the run:

- The first attempt of phase 1 and the first attempt of scenario 17 hit the Gemini free-tier quota (429, surfaced as 502, which is the correct provider mapping). Nothing was written either time. I waited about a minute, dropped the database (phase 1 only) and re-ran the phase. Both attempts are kept in [`evidence/logs/live-run.log`](evidence/logs/live-run.log) with a NOTE line; `live-run.json` holds only the successful re-runs.
- Database-down requests took about 3 s because the driver waits `serverSelectionTimeoutMS: 3000` before giving up. Model latency was about 0.8-1.6 s per call.
- Model wording is not asserted; only status codes, DB counts and whether the stored fact was recalled.

## Evidence

- Rendered request/response images and Postman collection: [`evidence/screenshots/`](evidence/screenshots/), [`evidence/postman_collection.json`](evidence/postman_collection.json)
- Captured data: [`evidence/live-run.json`](evidence/live-run.json)
- Server log and live-run output (including quota notes, the restart marker, the second server and the `ECONNREFUSED` 500s): [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Database snapshots with the actual synthetic documents after each step: [`evidence/logs/db-evidence.log`](evidence/logs/db-evidence.log)
- History transformation output: [`evidence/logs/history-transform.log`](evidence/logs/history-transform.log); index list: [`evidence/logs/indexes.log`](evidence/logs/indexes.log)
- Requests for the VS Code REST Client: [`requests.http`](requests.http)

## Database evidence

[`evidence/logs/db-evidence.log`](evidence/logs/db-evidence.log) was written by `scripts/db-evidence.mjs` after each step. Counts: empty database (0 / 0); after the fresh first turn 1 conversation / 2 messages; after the second turn 1 / 4; after the restart turn and the `demo-chat-2` turns 2 / 10; unchanged (2 / 10) after both 400 requests and after the 502; after recovery 2 / 12. Conversation titles stayed equal to the first prompt of each ID.

## Limitations

- **No authorization or ownership.** The conversation ID is only a partition key. Anyone who knows or guesses an ID can read it (`GET`) or add to it (`POST`). Use synthetic data on a local, single-user setup only.
- **Concurrent turns on one ID can interleave.** Two requests for the same ID each read the same history, call the model, then write; their pairs may be stored one after the other (or user messages next to each other) and neither saw the other's answer. No per-conversation lock or version check exists.
- **History grows unbounded.** Every turn sends the whole conversation: cost, latency and the context window grow. No window, summary or truncation is implemented (reserved for a later class).
- **No atomic two-message write** (see above); a failure between the upsert and the inserts leaves an empty or half-written turn.
- There is no DELETE endpoint (not required), and the ID-to-messages reference is not an enforced foreign key, so deleting or editing data by hand can leave orphans.
- The Map version from Milestone 1 is not available here; restarting the backend no longer loses history, but losing the database does.
- Bonus (React chat list wired to the GET routes) not built, by design.
