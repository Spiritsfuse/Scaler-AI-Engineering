# Week 3 / 02 - Multi-Conversation AI Chat UI (Milestone 2 of 3)

A React chat interface with **New Chat** and a sidebar of local chats. Each chat gets its own `crypto.randomUUID()` conversation ID, shows only its own transcript, and sends its ID with every call to the Map-backed `POST /api/tutor/chat` API. Replies are routed to the chat that asked, switching is blocked while a reply is loading, failed requests show an error notice (never a fake assistant reply), and refreshing the page clears the list on purpose (no browser persistence).

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [Assignment 02 - Multi-Conversation AI Chat UI](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/02-multi-chat-frontend.md)

> **About the backend in this folder.** It is a small **copy of the milestone-1 design** (Map keyed by conversation ID, copy-on-read, same validation and error mapping) so this milestone runs on its own. The **milestone-1 folder (`week-3/01-memory-enabled-tutor`) is the one graded for backend memory**; this folder is graded for the UI. No MongoDB is used here.

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM, plain JavaScript) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Config | dotenv | ^18.0.10 |
| LLM framework | langchain, @langchain/core | ^1.6.10, ^1.5.2 |
| Gemini chat model | @langchain/google (`ChatGoogle`) | ^0.2.18 |
| Validation | zod | ^4.6.7 |
| UI | react, react-dom | ^19.3.1 |
| Dev server / build | vite, @vitejs/plugin-react | ^8.4.3, ^6.3.1 |
| Tests | `node:test` (no extra libraries) | built in |

## Setup

```bash
cp .env.example .env          # fill in GEMINI_API_KEY (never commit .env)
npm install
npm run client:install
npm start                     # API    http://localhost:4202
npm run client:dev            # UI     http://localhost:5302  (proxies /api to 4202)
```

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | e.g. `gemini-3.5-flash-lite` |
| `PORT` | API port (default 4202) |
| `API_PROXY_TARGET` | (client, optional) where Vite proxies `/api`; used by the evidence run to aim a second UI at a deliberately broken API |

```bash
npm test                      # backend (tests/) + UI state (client/tests/)
```

## API contract (backend copy of milestone 1)

`POST /api/tutor/chat` with `{ "conversationId": "<UUID>", "prompt": "..." }` returns `{ "conversationId": "<same>", "response": "..." }`.
`DELETE /api/tutor/conversations/:id` returns `204` and forgets that conversation's server history.

| Field | Rules |
| --- | --- |
| `conversationId` | 1-100 characters from `A-Za-z0-9_-` (a UUID fits) |
| `prompt` | string, trimmed, not blank, max 4000 characters |

| Status | When |
| --- | --- |
| 200 | Answer produced; the user and assistant messages were stored |
| 204 | Conversation deleted (idempotent: unknown IDs also give 204) |
| 400 | Invalid ID or prompt, malformed JSON (the model is never called) |
| 404 / 413 | Unknown route / body over 50 kb |
| 502 | Provider failure or empty model answer; history is unchanged; no upstream text is leaked |

Order of one model call: system prompt, stored history (oldest first), current prompt exactly once. Both new messages are stored only after a successful non-empty answer. The Map is keyed by conversation ID and `get()` returns a copy.

## UI design

```
client/src/
  state/chatState.js    PURE state + reducer (unit-tested, no React, no network, no randomness)
  state/useChat.js      useReducer + network wiring, ID creation, in-flight guard
  services/api.js       sendChat / deleteConversation (fetch)
  components/           ChatList (sidebar), ChatHeader, Transcript, Composer
  App.jsx               layout only
```

State: `{ activeId, order[], chats: { [id]: { id, title, messages[] } }, pendingId }`. The visible transcript is **derived** from `activeId` (`selectActiveChat`), never stored twice.

How each requirement is met:

- **UUIDs.** `crypto.randomUUID()` runs in the lazy `useReducer` initializer (once, for the first chat) and in the New Chat handler. It is never called per request or per render. In React StrictMode dev builds the initializer runs twice but only one result is kept. IDs are passed into the reducer, so the reducer stays deterministic and testable.
- **Title.** Taken from the first user message (whitespace collapsed, cut at 32 characters). No LLM call.
- **Reply routing.** `send()` captures `originId = state.activeId` **before** the `await` and dispatches `REPLY_RECEIVED { id: originId }`, so the reply is appended to that chat with immutable updates even if the active chat had changed meanwhile.
- **Block while pending.** I chose both layers and document both: (1) New Chat, the chat list, send, remove and delete are disabled while a request is pending (the reducer also ignores those actions, and a `useRef` guard stops a double submit within one tick); (2) replies are still routed by the captured ID. A unit test forces an active-chat change mid-request and proves the reply still lands in the originating chat.
- **Empty input.** The Send button is disabled for blank input; pressing Enter on blank input shows "Type a message first." and sends nothing.
- **Failures.** A failed request appends `{ role: "error" }`, rendered as a dashed red "Request failed" notice that says it is not an answer. It is never `role: "assistant"` and never sent to the API. The server did not store that turn either, so the next prompt to the model will not contain the failed question even though it stays visible in the transcript.
- **No persistence.** Nothing is written to `localStorage`/`sessionStorage`/cookies. The footer says so, and the evidence run checks storage is empty after a refresh.
- **Bonus: delete.** Two buttons on the selected chat. *Remove from list* is **local only**: the chat disappears from the page but the server still holds its history in RAM under that ID. *Delete + forget on server* calls `DELETE /api/tutor/conversations/:id` for the selected ID first, and only on success removes the chat locally (on failure it keeps the chat and shows a notice).

## UI state vs server RAM vs the input actually sent to the LLM

| Layer | What it holds | Lifetime | Who can read it |
| --- | --- | --- | --- |
| **UI state** (React) | Chat list, titles, transcripts including error notices, the active ID | The page. A refresh clears it | Only this browser tab |
| **Server RAM** (`Map` by conversationId) | Only completed user/assistant turns (no system prompt, no errors) | Until the server restarts or the ID is deleted | Anyone who sends that ID (IDs are not authentication) |
| **Input sent to the LLM** (built per call) | System prompt + the server history for that ID + the current prompt once | One request | Gemini |

They are different things. The UI transcript can contain things the model never sees (error notices, or a failed question) and the server can still remember a chat the UI has forgotten: after the refresh in the live run the UI list was empty, but the server still answered `PELICAN-42` for the old ID (probe in the trace). The model has no memory of its own; it only sees the history array the server chooses to send. A chat in the UI is separated from other chats only because each one sends its own ID, which the server uses to pick which history to include. The network trace (`evidence/logs/network-trace.log`) is the proof: compare the transmitted IDs, not just what is on screen.

## Tests

`npm test` runs 51 tests offline (no key, no network): **27 backend** and **24 UI-state**.

- `tests/app.test.js` (real Express app on port 0, fake model): 400 for each invalid field/ID/prompt/JSON and the model never called; 413/404; 200 shape and echoed ID; exact message order (system, history, current prompt once); another ID gets no history; system prompt never stored; DELETE 204, idempotent, invalid ID 400 and a deleted chat starts fresh; model throws gives 502 with no leak and unchanged history (later prompts do not contain the failed one); empty/whitespace/thought-only output gives 502 and nothing stored; array content with `thought` parts; the store returns copies.
- `client/tests/chatState.test.js` (pure reducer, plain `node:test`): initial state, New Chat, titles (first message, long, blank), blank input blocked, second send blocked while pending, reply routed by ID even if the active chat changed, reply for a removed chat dropped, immutability, failure gives an error entry and no assistant message, retry after failure, switch/New Chat/remove blocked while pending, restore transcripts on switch, removal rules incl. last chat.

## Acceptance tests (brief scenario -> evidence)

| Scenario | Evidence |
| --- | --- |
| New chat A, two messages: same UUID in both requests | Step 3 of the trace; [ui-04](evidence/screenshots/ui-04-chat-a-two-messages.png) |
| New chat B: new ID, blank transcript | Step 4; [ui-05](evidence/screenshots/ui-05-new-chat-b-blank.png) |
| Question in B referring only to A: no A history | Step 5; [ui-06](evidence/screenshots/ui-06-chat-b-no-access-to-a.png); API scenario 3 |
| Switch back to A: transcript restored, follow-ups use A's ID | Step 7; [ui-08](evidence/screenshots/ui-08-switched-back-to-a.png), [ui-09](evidence/screenshots/ui-09-chat-a-followup.png) |
| Attempt switch during loading | Step 6; [ui-07](evidence/screenshots/ui-07-switch-blocked-while-loading.png) |
| Backend returns 502 | Step 10; [ui-14](evidence/screenshots/ui-14-backend-502-error-visible.png); API scenario 11 |
| Refresh page: list disappears | Step 8; [ui-10](evidence/screenshots/ui-10-after-refresh-list-gone.png) |
| Empty input blocked | Step 2; [ui-02](evidence/screenshots/ui-02-empty-input-blocked.png) |

`requests.http` has the API-level requests for the VS Code REST Client.

## Live results

Real Microsoft Edge (Playwright, headless) driving the real Vite UI against the real API with real Gemini (`gemini-3.5-flash-lite`). `scripts/ui-run.mjs` records the requests **the page actually sent** (`page.on('request')`) in [`evidence/logs/network-trace.log`](evidence/logs/network-trace.log). Lines marked `API PROBE` are node `fetch` calls used to read server memory, not page requests.

### UI scenarios (final run: 46/46 checks passed; the 502 scenario was re-captured separately, 5/5)

| # | Scenario | What actually happened | Verdict | Screenshot |
| --- | --- | --- | --- | --- |
| 1 | Page load | One blank chat with its own UUID; no request sent by loading | Pass | [ui-01](evidence/screenshots/ui-01-initial-blank-chat.png) |
| 2 | Empty input | Send disabled; Enter on blank/whitespace shows "Type a message first."; zero requests | Pass | [ui-02](evidence/screenshots/ui-02-empty-input-blocked.png) |
| 3 | Loading state | "Tutor is thinking..." while pending | Pass | [ui-03](evidence/screenshots/ui-03-loading-chat-a.png) |
| 4 | A, two messages | Two POSTs, the same `conversationId` as shown in the header; the model recalled `PELICAN-42` from message 1; title came from the first message | Pass | [ui-04](evidence/screenshots/ui-04-chat-a-two-messages.png) |
| 5 | New Chat B | Different UUID, blank transcript, two chats in the sidebar | Pass | [ui-05](evidence/screenshots/ui-05-new-chat-b-blank.png) |
| 6 | B asks about A's secret word | B's UUID sent; answer "I have no record of a secret word in this conversation." (the server log shows `historySent=0` for that call) | Pass | [ui-06](evidence/screenshots/ui-06-chat-b-no-access-to-a.png) |
| 7 | Switch during loading | Chat list, New Chat, textarea and Send disabled; forced clicks did nothing; still on B, no extra chat, no extra request; the reply then landed in B | Pass | [ui-07](evidence/screenshots/ui-07-switch-blocked-while-loading.png) |
| 8 | Switch back to A | A's 4 entries restored; follow-up carried A's UUID; model answered `PELICAN-42` | Pass | [ui-08](evidence/screenshots/ui-08-switched-back-to-a.png), [ui-09](evidence/screenshots/ui-09-chat-a-followup.png) |
| 9 | Refresh | One blank chat with a new UUID; local/session storage empty; the server still remembered the old A ID (probe) | Pass | [ui-10](evidence/screenshots/ui-10-after-refresh-list-gone.png) |
| 10 | Bonus: Remove from list (local only) | No request sent; server still answered for that ID (probe) | Pass | [ui-11](evidence/screenshots/ui-11-two-chats-before-delete.png), [ui-12](evidence/screenshots/ui-12-after-remove-from-list-only.png) |
| 11 | Bonus: Delete + forget on server | `DELETE /api/tutor/conversations/<selected UUID>` returned 204; the probe for that ID then got no memory | Pass | [ui-13](evidence/screenshots/ui-13-after-delete-and-forget.png) |
| 12 | Backend 502 | UI aimed (via `API_PROXY_TARGET`) at a second API with `GEMINI_API_KEY=invalid-key-for-failure-demo`; Gemini really rejected it; red "Request failed" notice, zero assistant entries, composer usable again, no upstream text shown | Pass | [ui-14](evidence/screenshots/ui-14-backend-502-error-visible.png) |

Honest notes about the runs: the free-tier quota (Gemini 429, which the API reports as 502) interrupted the first two runs (44/46 and 43/46 checks; the failures were real and are kept in the trace). In the final run it hit two requests in step 9; the script retried after 25 s and logged each `RETRY` line. Per-call latency in the trace was roughly 0.7 to 4.6 s. The UI timing and counts come from those runs, not from estimates.

### API scenarios (`scripts/live-run.mjs`, real Gemini)

Screenshots are **renders of captured request/response data** made by `tools/evidence/render.mjs` (Postman is not installed here); they are not Postman window grabs.

| # | Scenario | Status | What actually happened | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Chat A message 1 | 200 | `OK.`; conversationId echoed | Pass | [01](evidence/screenshots/01-chat-a-message-1-store-a-fact.png) |
| 2 | Chat A message 2, same ID | 200 | `PELICAN-42` (history used) | Pass | [02](evidence/screenshots/02-chat-a-message-2-same-id-recalls-it.png) |
| 3 | Chat B refers only to A | 200 | "I have no record of a secret word in this conversation." | Pass | [03](evidence/screenshots/03-chat-b-refers-only-to-a-isolation.png) |
| 4 | DELETE chat A | 204 | empty body | Pass | [04](evidence/screenshots/04-delete-chat-a-server-forgets-a.png) |
| 5 | Chat A after DELETE | 200 | "I have no record of a secret word in this conversation." | Pass | [05](evidence/screenshots/05-chat-a-after-delete-fresh-start.png) |
| 6 | Empty prompt | 400 | `prompt must not be empty` | Pass | [06](evidence/screenshots/06-validation-empty-prompt.png) |
| 7 | Whitespace prompt | 400 | same | Pass | [07](evidence/screenshots/07-validation-whitespace-only-prompt.png) |
| 8 | ID with a space | 400 | conversationId rule message | Pass | [08](evidence/screenshots/08-validation-bad-conversationid-space.png) |
| 9 | ID of 101 characters | 400 | conversationId rule message | Pass | [09](evidence/screenshots/09-validation-conversationid-101-characters.png) |
| 10 | DELETE invalid ID | 400 | conversationId rule message | Pass | [10](evidence/screenshots/10-validation-delete-with-invalid-id.png) |
| 11 | Provider failure (invalid-key instance) | 502 | `The AI service is unavailable right now. Please try again later.` (125 ms; upstream text stays in the server log) | Pass | [11](evidence/screenshots/11-provider-failure-invalid-key-instance-on-4212.png) |

Part of the "no record" answers comes from the system prompt, which tells the model to say so when something is not in the conversation. The structural proof of isolation is that the request carried no history: the server log shows `historySent=0` for chat B.

## Evidence

- [`evidence/logs/network-trace.log`](evidence/logs/network-trace.log): requests the page sent, with IDs, prompts and statuses, plus the scenario checks.
- [`evidence/screenshots/`](evidence/screenshots/): `ui-NN-*.png` are real browser screenshots of the UI; `NN-*.png` are renders of API data.
- [`evidence/logs/live-run.log`](evidence/logs/live-run.log): API live-run output and the server consoles (no secrets). It contains two lines from another assignment's script that happened to call port 4202; they are marked.
- [`evidence/live-run.json`](evidence/live-run.json), [`evidence/postman_collection.json`](evidence/postman_collection.json) (import into Postman).

Reproduce: start the good API (4202), a second API with the invalid key (`GEMINI_API_KEY=invalid-key-for-failure-demo PORT=4212 node src/server.js`), Vite on 5302 and a second Vite for the failure case (`API_PROXY_TARGET=http://localhost:4212 npx vite --port 5312 --bypass-lock`), then `node scripts/ui-run.mjs` and `node scripts/live-run.mjs && node ../../tools/evidence/render.mjs .`.

## Limitations

- **RAM lifetime.** The server forgets everything on restart; the UI forgets on refresh. Neither is persistence (Assignment 03 adds MongoDB).
- **IDs are not authorization.** Anyone who knows or guesses an ID can read/continue that conversation or delete it. Local single-user classroom app only.
- **Concurrent turns.** Two requests for the same ID at once could interleave their history writes. The UI allows one request at a time, but a second tab or Postman is not stopped; there is no lock.
- **Growing context.** The whole history is sent each time, with no limit, window or summary: cost and latency grow per turn and a long chat will eventually hit the model's context limit. Server memory also grows with every conversation.
- **Orphaned server memory.** *Remove from list* (and a page refresh) leave history on the server; only the delete button (or a restart) frees it.
- **Error turns.** A failed question stays visible in the UI but is not part of the model's context.
- The live runs used the Gemini free tier, which can rate-limit (429, shown as 502).
