# 01 - Personalized AI Study Plan Generator (StudyPilot extension)

A StudyPilot extension. A student picks a saved study goal, **previews** a day-wise AI plan (nothing is written to MongoDB), can **regenerate** it as often as they like, edits the draft if they want, and **confirms** it to save it. The deadline rules (inclusive UTC calendar days, no past deadlines, at most 30 days) are computed in JavaScript from the goal stored in MongoDB, never from client input and never left to the prompt. Confirming does not call Gemini again, rejects a preview made before the goal was edited (409), and, as the bonus, cannot save the same approved draft twice.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [Personalized AI Study Plan Generator](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-2/01-personalized-study-plan.md)

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Database | mongoose (MongoDB) | ^8.9.0 |
| Config | dotenv | ^18.0.10 |
| LLM framework | langchain | ^1.6.10 |
| Messages | @langchain/core | ^1.5.2 |
| Gemini chat model | @langchain/google (`ChatGoogle`) | ^0.2.18 |
| Validation | zod | ^4.6.7 |
| Client | React 19 + Vite 6 (`client/`) | see `client/package.json` |
| Tests | `node:test` + `fetch` + real MongoDB (no extra libraries) | built in |

Model `gemini-3.5-flash-lite`, one `ChatGoogle` instance (`maxRetries: 2`), no temperature override. Plain-text answers.

## What changed compared with the StudyPilot starter

The starter's `generatePlan` controller called Gemini and then `StudyPlan.create(...)` in the same function (generation and persistence were coupled), so a student could never read a plan before it was saved, and "regenerate" meant piling up saved plans.

- `POST /api/plans/generate` (generate + save) is **retired**. It now answers `410 Gone` and points to the two new endpoints. It calls no model and writes nothing (test + live scenario 15).
- `POST /api/plans/preview`: fetch goal, validate dates, call the planner, return the text. No database write.
- `POST /api/plans/confirm`: validate the approved draft, check the goal version, save. No model call.
- Kept: goals CRUD, plans CRUD, the `StudyGoal` and `StudyPlan` models (one additive field, `draftKey`, for the bonus), the `config/ models/ controllers/ routes/ services/ prompts/` layout (now under `src/`), the stateless `POST /api/ai/chat`.
- Cleaned: `createApp({ model, now, logger })` factory with an injected model and clock, zod validation everywhere, consistent JSON errors, the model built from env in one place.
- Starter bugs fixed in the assistant: assistant answers were stored with role `system`, and an in-memory `Map` kept conversation history (and `memory.service.js` was a global, unbounded, single-instance store). Memory is a later class, so the chat is now **stateless**: every question is a fresh `[system, human]` call and the Chat page says so. `memory.service.js` was removed.
- Also fixed: the starter's unused/duplicated `generatePlan` in `controllers/plans.js` (it silently saved a `manual` plan), a hard-coded `temperature: 0.2`, the `maxOutputTokens: 5000` cap that could truncate a 30-day plan, and `days <= 0` arithmetic based on `Math.round` of a local `Date` difference.

## Setup

Needs Node >= 20 and a MongoDB (local `mongod`, Docker `docker run -p 27017:27017 mongo:8`, or Atlas).

```bash
cp .env.example .env          # fill in GEMINI_API_KEY and MONGO_URI
npm install
npm run seed                  # synthetic React goal (Hooks, Routing, Redux; deadline = today + 4 days; 1.5 h; Beginner)
npm start                     # API on http://localhost:4101

npm run client:install        # once
npm run client:dev            # React app on http://localhost:5201 (proxies /api to 4101)
npm test                      # offline: fake model, real MongoDB
```

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key (never commit `.env`; never printed) |
| `GEMINI_MODEL` | Model id, e.g. `gemini-3.5-flash-lite` |
| `MONGO_URI` | Connection string incl. database name, e.g. `mongodb://127.0.0.1:27017/study_pilot_ai` or an Atlas `mongodb+srv://...` string |
| `PORT` | API port (default 4101) |
| `MONGO_URI_TEST` | Tests only: MongoDB base URI (default `mongodb://127.0.0.1:27017`); each test file uses a unique throw-away database that is dropped afterwards |

The live run in this README used a **local mongod on port 27111** (database `w2_01_study_plan`), not Atlas. To use Atlas, put the Atlas SRV string in `MONGO_URI`; nothing else changes. The server exits at start-up with a clear message if the key, model or `MONGO_URI` is missing or MongoDB is unreachable.

## API contract

### `POST /api/plans/preview`

```json
{ "goalId": "<existing MongoDB goal id>" }
```

200:

```json
{ "goalId": "6b20eaaf492de747732e7ae8", "days": 5, "availableHours": 7.5,
  "goalVersion": "2026-12-15T07:22:23.242Z", "generatedPlan": "Day 1 (2026-12-15):\n- 0.5 h: ..." }
```

`days` and `availableHours` are computed in code from the stored goal; `goalVersion` is the goal's `updatedAt` as an ISO string. Extra body fields (hours, deadline, days) are ignored.

### `POST /api/plans/confirm`

```json
{ "goalId": "...", "goalVersion": "<from the preview>", "generatedPlan": "<the text the student approved>" }
```

201 with the saved `StudyPlan` (`source: "ai"`, `goalId`, `generatedPlan`, `title: "AI Study Plan: <subject>"`). The text is a **student-approved, editable draft**: it is stored as submitted and is not claimed to be independently verified model output.
Bonus: a repeat of the same approved draft returns **200** with the already saved plan and header `Idempotent-Replay: true`.

| Field | Rules |
| --- | --- |
| `goalId` | string, 24 hex characters |
| `goalVersion` | string parseable as a date (compared as an instant with the goal's current `updatedAt`) |
| `generatedPlan` | string, not blank (whitespace-only rejected), at most 50,000 characters (the model limit) |

### Status codes (preview and confirm)

| Status | When | Example body |
| --- | --- | --- |
| 200 | Preview ok; confirm replay of an already saved identical draft | see above |
| 201 | Draft saved | the plan |
| 400 | Malformed JSON; invalid `goalId`; missing/blank/oversized fields; deadline already passed; more than 30 days (preview: the model is never called) | `{ "error": "AI plans support at most 30 days; this goal spans 46 days. Choose a nearer deadline." }` or `{ "error": "Invalid request", "details": [{ "field": "goalId", "message": "..." }] }` |
| 404 | Well-formed but unknown goal | `{ "error": "Study goal not found" }` |
| 409 | Goal edited after the preview | `{ "error": "The study goal was edited after this preview. Request a new preview before saving." }` |
| 410 | `POST /api/plans/generate` (retired) | `{ "error": "POST /api/plans/generate is retired. Use ..." }` |
| 413 | Body over 200 kb | `{ "error": "Request body is too large" }` |
| 502 | Provider failure, or empty model answer (nothing saved) | `{ "error": "The AI service is unavailable right now. Please try again later." }` |
| 500 | Database error or any unexpected error | `{ "error": "Internal server error" }` |

Upstream and database error text is never sent to clients; only the first line is logged (`[planner] 502 ...`, `[api] 500 ...`). Every request logs `[http] METHOD path -> status (ms)`, and every model call logs `[planner] invoking model ...`, which is how "no model invocation" is proven.

### Other endpoints (kept from StudyPilot, now zod-validated)

`GET/POST /api/goals`, `PATCH/DELETE /api/goals/:id` (delete is 409 while plans exist), `GET/POST /api/plans` (manual plans only), `GET/PATCH/DELETE /api/plans/:id`, `POST /api/ai/chat` (`{ "prompt": "..." }` -> `{ "response": "..." }`, stateless), `GET /health`. Invalid ids are 400, unknown ids 404.

## What the model does vs what JavaScript/database enforces

| Concern | Who | Where |
| --- | --- | --- |
| Which goal, its hours, topics, deadline | **MongoDB** (client values ignored) | `planning.service.js` `loadGoal` |
| Inclusive UTC calendar days, past deadline, > 30 days, `availableHours` | **JavaScript**, before any model call | `lib/planningWindow.js` |
| Goal edited after preview (409), deadline passed since preview | **JavaScript + MongoDB** `updatedAt` | `confirm()` |
| Draft not blank, <= 50,000 chars, ids well-formed | **zod** + Mongoose model | `validation.js` |
| No second plan for the same approved draft | **MongoDB unique index** + deterministic key | `draftKey`, `saveDraft()` |
| Preview/regenerate never write | **code structure**: preview has no write call | tests + DB evidence |
| Provider failure / empty text -> 502 | **JavaScript** | `planner.service.js` |
| Writing the day-wise plan, choosing what to study when, practice and revision, difficulty for a Beginner | **the model** | `prompts/GoalPrompt.js` |
| Keeping each day within `hoursPerDay` and the sum within the budget | **the model, asked in the prompt; NOT enforced in code** | see "Time budget" below |

### Why a prompt instruction alone cannot enforce a hard application constraint

A prompt is a request to a probabilistic text generator, not a check. The model may ignore it, misread it, get arithmetic wrong, be steered by text inside the goal data (prompt injection), or change behaviour between model versions; and nothing in the system notices when that happens. A rule such as "never plan more than 30 days" or "stay within 7.5 hours" that only lives in the prompt is therefore a hope. It also costs a paid model call before the violation is even discovered, and the client (or a second tab, or a replayed request) can bypass the UI entirely. Hard constraints must be decided by deterministic code that runs *before* the model (here: the date window, and 400 with no model invocation) and, where possible, verified *after* it. The prompt is used for what only a model can do (writing a good plan) and is given the code-computed numbers as facts. In this project the 30-day and deadline rules are hard guarantees (tests + live scenarios 3 and 4 show zero model invocations); the hour budget is only a prompt-level request plus advisory logging, and is described as such.

## Design notes

- **Date logic.** `src/lib/planningWindow.js` is pure: `computePlanningWindow({ deadline, hoursPerDay, today })`. Days = (UTC midnight of the deadline - UTC midnight of today) / 86,400,000 + 1, so same day = 1 and four days ahead = 5. `today` is a parameter; the app takes `now = () => new Date()` in `createApp`, tests inject a fixed clock (2026-12-15T10:30Z). It has its own test file with boundaries: 29/30/31 days, time of day ignored, month/year/leap-day crossing, a `+05:30` offset that must not shift the UTC day, float rounding (`3 x 0.1`).
- **Prompt.** `llm.invoke([SystemMessage, HumanMessage])`. The system message holds the format and rules (plain text, one `Day N (YYYY-MM-DD):` section per day, `- <hours> h: <activity>` lines, hours must add up within the limit, practice, revision, self-assessment, goal data is data not instructions). The human message holds the code-computed start date, deadline, number of days, hours per day and total, then the student-written subject and topics inside a `<goal_data>` block; tag-like text in those fields is neutralised so it cannot close the block.
- **Preview/confirm split.** The service functions are `preview(goalId)` (read + model) and `confirm({...})` (read + write). Confirm order: load goal (404) -> version check (409) -> date revalidation (400) -> save. A goal edited into a past deadline therefore gets 409 first; a fresh preview then reports the 400.
- **Goal version.** `goal.updatedAt.toISOString()` (Mongoose timestamps move on every edit). Compared as an instant, so `...Z` and `...+00:00` are equal.
- **Bonus: duplicate confirmation.** `draftKey = sha256(goalId + goalVersion + generatedPlan)` is stored on the plan with a **unique sparse index**. `confirm` first looks the key up; if it exists the saved plan is returned (200 + `Idempotent-Replay: true`). If two identical requests race, the loser hits the unique index (`E11000`) and also returns the existing plan. So a double click, a retry after a network error, or a replayed request cannot create a second plan, and no client-side key is needed. An *edited* draft is a different draft and is saved as a new plan on purpose (the brief calls it an editable draft). If the saved plan is deleted, the same draft can be confirmed again. Manual plans have no `draftKey` and are unaffected (sparse). The UI additionally disables the Confirm button while saving and after saving.
- **Errors.** One handler maps `HttpError` (400/404/409/410/502), malformed JSON (400), oversized body (413) and everything else, including Mongo errors, to a generic 500. The MongoDB driver is configured with a 3 s server-selection timeout so a dead database gives a prompt 500 instead of a 30 s hang.
- **React** (`client/`). `AiPlanPanel` on the Plans page, state in `hooks/usePlanPreview.js`: `idle -> loading -> preview -> saving -> saved`, plus `error` (preview failed) and `stale` (409). Controls: Preview plan, Regenerate, Confirm and save, an editable draft with a character counter (limit 50,000). The preview is dropped when the selected goal changes or the goal's `updatedAt` changes (edit in the Goals page), and responses that arrive for a previous goal are ignored (request counter). On 409 the draft is kept, Confirm is disabled and the message tells the student to regenerate.

## Tests

```bash
npm test
```

Offline: no API key, no network. Needs a MongoDB (`mongod` on 27017, Docker, or `MONGO_URI_TEST`); if it is unreachable the tests fail with "MongoDB is not reachable: start mongod ... or set MONGO_URI_TEST". They start the real Express app on port 0, call it with `fetch`, use a fake chat model that records every call and a fixed clock, and a throw-away database that is dropped afterwards.

**83 tests, 83 pass** (`# tests 83 / # suites 13 / # pass 83 / # fail 0`). Coverage:

- `tests/planningWindow.test.js` (pure dates): same day, +4 days, past, 30 vs 31 days, time-of-day, offsets, month/year/leap boundaries, invalid dates, rounding.
- `tests/prompt.test.js`: budget numbers in the prompt, goal text only in the data block, system message free of goal text, tag injection neutralised, day-heading counter.
- `tests/planning.test.js` (preview/confirm/bonus): 5 days / 7.5 h and `goalVersion`; deadline today; client hours ignored; past deadline and 31 days -> 400 with zero model calls, 30 days accepted; regenerate creates no plan; invalid/unknown ids; provider throws -> 502 without leaking text; empty / whitespace / thought-only answers -> 502; thought parts skipped; DB error on goal load and on save -> 500 generic; injectable clock; confirm saves one `ai` plan with the right goalId and no model call; edited draft saved as approved; goal edit -> 409 then a fresh preview works; equivalent ISO format accepted; deadline passed between preview and confirm -> 400; invalid/unknown ids; eight invalid bodies, exactly 50,000 characters accepted; duplicate confirm -> 200 replay, six parallel identical confirms -> one document, edited text -> new plan, delete then re-confirm, manual plans unaffected by the unique index; retired route -> 410.
- `tests/api.test.js`: goals CRUD and its validation, delete refused while plans exist, plans CRUD (tasks keep ids, cannot create an `ai` plan manually), stateless chat (fresh two-message call each time, validation, 502, empty answer), malformed JSON 400, oversized 413, unknown route 404, health.

## Acceptance tests

Run the requests in `requests.http` with the VS Code REST Client (replace the ids), or `node scripts/live-run.mjs`.

| Scenario (brief) | Expected | Request in `requests.http` | Automated test |
| --- | --- | --- | --- |
| Goal four days ahead, 1.5 h/day | 5 days; 7.5 h | `### 1` | `planning.test.js` first test |
| Deadline today | One-day plan | `### 2` | "deadline today gives a one-day plan" |
| Past deadline / over 30 days | 400, no model call | `### 3`, `### 4` | "past deadline", "31 days" |
| Preview and regenerate | No new StudyPlan | `### 5`, `### 5b` | "preview twice" |
| Confirm preview | One saved plan, right goalId | `### 6` | "saves one ai plan" |
| Goal edited after preview | 409 | `### 7a`, `### 7b` | "goal edited after preview" |
| Invalid / unknown id | 400 / 404 | `### 8a`, `### 8b` | "invalid goalId formats", "unknown but well-formed id" |
| Empty model answer | 502, no plan | (needs a fake model) | "model returns empty string / whitespace / thought-only" |
| Provider failure | 502, no plan | `### 9` | "model throws" |
| Blank / oversized draft | 400 | `### 10a`, `### 10b` | `invalidBodies` cases |
| Bonus: duplicate confirm | one plan | `### 11` | "bonus: duplicate confirmation" |
| Database error | 500 | `### 13` | "database error while ..." |

The brief's "empty model answer -> 502" cannot be provoked on demand from the real Gemini, so it is covered by the offline tests (fake model) only; it was not captured live.

## Live results

Run on 15 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`) via LangChain and a real local MongoDB (`mongod` 8.2, port 27111), with `node scripts/live-run.mjs` (all data synthetic; "today" = 2026-12-15 UTC, so the seed goal's deadline is 2026-12-19). The PNGs are **renders of the captured request/response data** (`tools/evidence/render.mjs`), **not Postman window grabs**; Postman is not installed here. Raw data: [`evidence/live-run.json`](evidence/live-run.json). The server log shows `[planner] invoking model` for each model call, so the scenarios that must not call the model are proven by the absence of that line (the script also counts invocations per request in each item's note).

| # | Scenario | Status | What actually happened | Result | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Goal 4 days ahead, 1.5 h/day | 200 (2.2 s) | `days: 5`, `availableHours: 7.5`, `goalVersion: 2026-12-15T07:22:23.242Z`, 5-day plan, 1 model invocation | Pass | [01](evidence/screenshots/01-preview-goal-4-days-ahead-1-5-h-day.png) |
| 2 | Deadline today | 200 (1.4 s) | `days: 1`, `availableHours: 1.5`, one `Day 1` section | Pass | [02](evidence/screenshots/02-preview-deadline-today.png) |
| 3 | Past deadline | 400 (7 ms) | "The study goal deadline has already passed..."; 0 model invocations | Pass | [03](evidence/screenshots/03-preview-past-deadline.png) |
| 4 | Deadline > 30 days | 400 (6 ms) | "AI plans support at most 30 days; this goal spans 46 days"; 0 model invocations | Pass | [04](evidence/screenshots/04-preview-deadline-more-than-30-days-away.png) |
| 5 | Regenerate (preview twice more) | 200, 200 | New texts each time; StudyPlan count 0 before, 0 after (also in [`db-evidence.log`](evidence/logs/db-evidence.log)). The first call got 502 twice (free-tier quota) and the script retried | Pass | [05](evidence/screenshots/05-preview-again-regenerate.png), [06](evidence/screenshots/06-preview-a-third-time-regenerate.png) |
| 6 | Confirm | 201 (10 ms) | `source: "ai"`, `goalId` = seed goal, text = preview text; 0 model invocations; DB: exactly 1 plan | Pass | [07](evidence/screenshots/07-confirm-the-first-preview.png) |
| 7 | Goal edited after preview, then confirm | 409 (6 ms) | Goal PATCHed (`hoursPerDay` 1.5 -> 2), then "The study goal was edited after this preview. Request a new preview before saving."; DB still 1 plan | Pass | [09](evidence/screenshots/09-preview-before-editing-the-goal.png), [10](evidence/screenshots/10-confirm-after-the-goal-was-edited.png) |
| 8 | Invalid id / unknown valid id | 400 / 404 | `goalId must be a valid 24-character id` / `Study goal not found`; 0 model invocations | Pass | [11](evidence/screenshots/11-invalid-goalid.png), [12](evidence/screenshots/12-unknown-well-formed-goalid.png) |
| 9 | Provider failure (second instance, key `invalid-key-for-failure-demo`, port 4191) | 502 (242 ms) | Generic "AI service is unavailable" body; DB count unchanged at 1. Gemini really rejected the call | Pass | [16](evidence/screenshots/16-provider-failure-second-instance-invalid-api-key.png) |
| 10 | Blank / 50,001-char `generatedPlan` on confirm | 400 / 400 | `generatedPlan must not be blank` / `must be at most 50000 characters` | Pass | [13](evidence/screenshots/13-confirm-with-blank-generatedplan.png), [14](evidence/screenshots/14-confirm-with-generatedplan-over-50-000-characters.png) |
| 11 | Bonus: duplicate confirm of the same draft | 200 (5 ms) | Same `_id` as #6, header `Idempotent-Replay: true`; DB still 1 plan | Pass | [08](evidence/screenshots/08-duplicate-confirm-of-the-same-approved-draft-bonus.png) |
| 12 | Retired `/api/plans/generate` | 410 | Points to preview/confirm; no model call, nothing saved | Pass | [15](evidence/screenshots/15-retired-coupled-route-api-plans-generate.png) |
| 13 | Database unavailable (private mongod stopped, API kept running) | 500 (3.06 s) | `{"error":"Internal server error"}`; server log `[api] 500 unexpected error (MongoServerSelectionError): connect ECONNREFUSED 127.0.0.1:27111` (first line only) | Pass | [17](evidence/screenshots/17-database-unavailable-private-mongod-stopped.png) |
| 14 | Recovery (mongod restarted, API not restarted) | 200 (52 ms) | Saved plan still there | Pass | [18](evidence/screenshots/18-database-back-mongod-restarted.png) |

Empty-model-answer 502 was not captured live (see above). Latency: previews took 1.4 to 2.5 s; `maxRetries: 2` inside `ChatGoogle` did not help with the quota errors below.

**Honest notes on the runs.** Both runs are kept in [`evidence/logs/live-run.log`](evidence/logs/live-run.log). Run 1: scenario 2 returned 502 twice because Gemini answered "You exceeded your current quota" (free-tier rate limit on a key shared with other work on this machine), and the provider-failure instance was started on port 4102, which another process on this machine already used, so that request never reached my instance (404 "Route not found"). I moved the failure instance to port 4191, added a 20-second wait-and-retry (max 2) to the script for 502 on model calls, wiped my own live database and re-ran everything: run 2 is what the tables, screenshots and `live-run.json` show. In run 2, scenario 5's first call needed two retries after 502 quota answers.

### UI screenshots (real React app + real API, driven with Playwright/Edge)

`node scripts/ui-shots.mjs` with the API on 4101 and `npm run client:dev` on 5201.

| State | File |
| --- | --- |
| Loading ("Generating your plan with Gemini...") | [ui-01-loading.png](evidence/screenshots/ui-01-loading.png) |
| Preview shown (5 days, 7.5 h, editable draft, Regenerate / Confirm) | [ui-02-preview.png](evidence/screenshots/ui-02-preview.png) |
| Confirmed / saved (green notice, plan card with `ai` tag appears below) | [ui-03-confirmed.png](evidence/screenshots/ui-03-confirmed.png) |
| Stale preview, 409 message (goal edited from outside after the preview; draft kept, Confirm disabled) | [ui-04-stale-409.png](evidence/screenshots/ui-04-stale-409.png) |
| Error state (past-deadline goal: "Could not generate a plan: ...") | [ui-05-error.png](evidence/screenshots/ui-05-error.png) |

The script also printed (and confirmed) that switching to another goal clears the preview. The footer text in the sidebar still says "Class 3" (unchanged starter text).

## Manual check: do the time allocations respect the budget?

The brief asks for this to be checked by hand. I read the generated plans of the live run (scenario 1, 2, 5, 6, 9 and the three plans produced through the UI). What I observed:

- Every sampled plan had exactly one `Day N (date)` section per available day (5/5, 1/1) with the dates from the prompt, and the hours listed per day added up to exactly 1.5 h, 7.5 h in total for the 5-day plans and 1.5 h for the one-day plan. `scripts/budget-check.mjs` (advisory, results in [`evidence/logs/budget-check.log`](evidence/logs/budget-check.log)) sums the `- N h:` lines and agrees: 0 days over the limit in the 5 sampled previews.
- Content was reasonable at a skim level: Hooks, then Routing, then Redux, a combined final day, a revision/self-assessment line every day.
- Weak points: the plans are thin. Practice blocks are often 0.2 to 0.3 h (12 to 18 minutes), which is short for a Beginner building a component; a mini app that connects Redux, Routing and Hooks in 0.5 h on the last day is optimistic; the one-day plan squeezes three topics into 1.5 h. "Respects the budget" here means the arithmetic is right, not that the plan is pedagogically strong.
- Limits of this check: only about eight plans, all for the same synthetic goal shape, one model, one afternoon. It does not show that the model *always* stays within budget, and the API does not enforce it. A violation would only be visible in the logged `dayHeadings=N/N` advisory (the heading count is logged, hours are not checked).

## Evidence

- API request/response renders (not Postman grabs), one per scenario: [`evidence/screenshots/`](evidence/screenshots/) (`01`-`18`), Postman collection: [`evidence/postman_collection.json`](evidence/postman_collection.json)
- UI screenshots: [`evidence/screenshots/ui-01-loading.png`](evidence/screenshots/ui-01-loading.png) ... `ui-05-error.png`
- Captured data: [`evidence/live-run.json`](evidence/live-run.json)
- Server + script log, both runs: [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Real MongoDB documents/counts before and after key steps: [`evidence/logs/db-evidence.log`](evidence/logs/db-evidence.log)
- Budget reading aid: [`evidence/logs/budget-check.log`](evidence/logs/budget-check.log)
- Requests for the VS Code REST Client: [`requests.http`](requests.http)

### Database evidence (summary)

Run 2 in `db-evidence.log`: before any request 5 synthetic goals / 0 plans; after preview + two regenerations still 0 plans; after confirm 1 plan (`source=ai`, `goalId` = seed goal, a `draftKey`); after the duplicate confirm still 1; after the 409 still 1; after the provider failure still 1; after mongod stop/start still the same plan. The UI run added 2 goals and 1 plan (the confirmed UI demo goal). The first section of the file is run 1 with the same checkpoints.

## Limitations

- The hour budget is requested in the prompt but not enforced or verified in code (see above); only the day count and date rules are hard guarantees.
- Dates are UTC calendar days. A student far from UTC may see "today" differ by a day near midnight UTC.
- The duplicate guard is content-based: it stops accidental double confirmation of an identical draft, not two deliberately different drafts. There is no authentication, per-user ownership, rate limiting or request timeout on the model call beyond `maxRetries: 2`.
- Free-tier Gemini quotas can return 502 for valid requests; the UI shows the error and lets the student try again.
- The empty-model-answer 502 is tested offline only. The assistant chat has no UI tests.
- Live evidence uses a local mongod, not Atlas.
