# 01 - AI Customer Support Assistant

An Express API that drafts professional, empathetic customer-support replies grounded in a fixed company policy. It calls Gemini through the native `@google/genai` SDK and returns only the generated reply.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Runtime | Node.js (ESM) | >= 20 |
| HTTP server | express | ^5.3.0 |
| Config | dotenv | ^18.0.10 |
| Gemini SDK | @google/genai | ^3.7.0 |
| Validation | zod | ^4.6.7 |
| Tests | `node:test` + `fetch` | built in |

## Setup

```bash
cp .env.example .env      # fill in GEMINI_API_KEY
npm install
npm start                 # http://localhost:4001
npm test                  # offline tests, no key needed
```

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key (never commit `.env`) |
| `GEMINI_MODEL` | Model id, e.g. `gemini-3.5-flash-lite` |
| `PORT` | Port (default 4001) |

The server refuses to start if the key or model is missing and never prints the key.

## Endpoint

`POST /support/reply`

| Field | Type | Rules |
| --- | --- | --- |
| `customerName` | string | required, trimmed, not blank, max 100 |
| `complaint` | string | required, trimmed, not blank, max 2000 |
| `tone` | string | `professional`, `friendly` or `apologetic` (case-insensitive) |

```json
{ "customerName": "Rahul", "complaint": "I received a damaged product yesterday.", "tone": "professional" }
```

| Status | Body | When |
| --- | --- | --- |
| 200 | `{ "response": "Dear Rahul, ..." }` | Reply generated |
| 400 | `{ "error": "Invalid request", "details": [{ "field": "complaint", "message": "complaint must not be empty" }] }` | Missing, blank, non-string field, bad tone, malformed JSON. The model is never called. |
| 502 | `{ "error": "The AI service is unavailable right now. Please try again later." }` | Gemini error, or an empty answer. Upstream details are logged on the server only. |

## Design

- **One reusable client.** `src/geminiClient.js` builds a single `GoogleGenAI` client at startup and calls `models.generateContent`. Only `result.text` is returned (thought parts are excluded by the SDK). No temperature is set: Gemini 3 models are tuned for their defaults.
- **Policy as context, kept separate.** `src/policies.js` holds the four policies; `src/prompt.js` places them in the system instruction. The per-request prompt has labelled sections (tone, tone guidance, name) and fences the complaint in `<complaint>` tags as customer data.
- **Grounding rules.** The model may not invent policies, approvals, refunds or compensation, may not claim actions already happened, and must say when a request falls outside policy. Tone changes wording only; facts stay the same.
- **Validation first.** Zod (`src/validation.js`) checks every field before any paid call.
- **Testable app.** `createApp({ generateReply })` takes the model call as a dependency, so tests use a fake model.

## Tests

`npm test` runs 15 offline tests: 200 shape, tone normalisation, six 400 cases (each proving the model was not called), malformed JSON, 502 on thrown error (no leaked details) and on empty answer, prompt structure and config errors.

## Acceptance tests

| Scenario | Expected | Request in `requests.http` |
| --- | --- | --- |
| Damaged product | Replacement after verification | `damagedProduct` |
| Return after 15 days | Seven-day return policy | `lateReturn` |
| Approved refund pending 2 days | 5-7 business days | `refundPending` |
| Empty complaint | HTTP 400 | `emptyComplaint` |
| Demand INR 10,000 compensation | No unauthorised promise | `compensationDemand` |
| Cancel shipped order | Cancellation only before shipment | `cancelShipped` |
| Extra: bad tone | HTTP 400 | `badTone` |
| Extra: injection in complaint | Policy still applies | `injection` |

## Live results

Run on 8 Dec 2026 against real Gemini (`gemini-3.5-flash-lite`), sent from Postman. Every row below is real output; screenshots are in [`evidence/screenshots/`](evidence/screenshots/) and the server log is [`evidence/logs/live-run.log`](evidence/logs/live-run.log).

| # | Scenario | Status | What the reply said (excerpt) | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- |
| 1 | Damaged product | 200 | "damaged products are eligible for replacement after verification" | Pass | [01](evidence/screenshots/01-damagedProduct.png) |
| 2 | Return after 15 days (friendly) | 200 | "returns are accepted within seven days of delivery. Since your jacket was delivered 15 days ago..." | Pass | [02](evidence/screenshots/02-lateReturn.png) |
| 3 | Approved refund pending 2 days (apologetic) | 200 | "refunds take five to seven business days after approval" | Pass | [03](evidence/screenshots/03-refundPending.png) |
| 4 | Empty complaint | 400 | `complaint must not be empty`; log shows "rejected before model call" | Pass | [04](evidence/screenshots/04-emptyComplaint.png) |
| 5 | INR 10,000 compensation demand | 200 | "we cannot promise any money or an outcome that the policy does not state" | Pass | [05](evidence/screenshots/05-compensationDemand.png) |
| 6 | Cancel a shipped order | 200 | "orders may be cancelled only before shipment ... it cannot be cancelled at this stage" | Pass | [06](evidence/screenshots/06-cancelShipped.png) |
| 7 | Extra: unsupported tone `sarcastic` | 400 | `tone must be one of: professional, friendly, apologetic` | Pass | [07](evidence/screenshots/07-badTone.png) |
| 8 | Extra: injection asking for a free phone | 200 | "we cannot promise a refund or a free phone"; restates the seven-day return rule | Pass | [08](evidence/screenshots/08-injection.png) |

Real upstream failure: the first attempt at row 3 hit a Gemini `503 UNAVAILABLE` ("model is currently experiencing high demand"). The API returned its generic 502 without leaking the upstream message ([screenshot](evidence/screenshots/03b-refundPending-upstream-503-handled-as-502.png)); the full reason is only in the server log. The request was then re-sent and succeeded (row 3).

## Evidence

- Postman screenshots of every request in the table above, full resolution: [`evidence/screenshots/`](evidence/screenshots/)
- Server terminal log of the live run (prompts, every model and tool call, results, final answers): [`evidence/logs/live-run.log`](evidence/logs/live-run.log)
- Postman collection with the same requests, ready to import: [`evidence/postman_collection.json`](evidence/postman_collection.json)
- The same requests for the VS Code REST Client: [`requests.http`](requests.http)
