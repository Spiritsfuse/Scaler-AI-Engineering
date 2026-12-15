# Week 2 - Full-Stack AI Apps with MERN, Dynamic Prompts and MongoDB

Three MERN back ends with React front ends. Each one builds a prompt from saved database records, calls Gemini through LangChain, and keeps every hard rule (dates, ids, state transitions, what gets saved) in JavaScript and MongoDB instead of the prompt. Each folder installs, tests and runs on its own.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [AI Engineering Week 2 assignments](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/tree/main/assignments/week-2)

## Assignments

| # | Assignment | Brief | API / UI ports | Main concept | Offline tests | Live run |
| --- | --- | --- | --- | --- | ---: | --- |
| 01 | [Personalized Study Plan Generator](01-personalized-study-plan/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-2/01-personalized-study-plan.md) | 4101 / 5201 | Preview without saving, confirm with a stale-goal check (StudyPilot extension) | 83 | 14 scenarios + bonus (idempotent confirm) |
| 02 | [AI Interview Preparation Workspace](02-interview-prep/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-2/02-ai-interview-preparation.md) | 4102 / 5202 | Two system prompts, saved profile as context | 62 | 26 requests + bonus (rubric selector) |
| 03 | [AI Project Submission Reviewer](03-project-reviewer/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-2/03-ai-project-reviewer.md) | 4103 / 5203 | Rubric-grounded drafts and human approval | 76 | 32 requests + bonus (second draft) |

Live runs were made on 15 Dec 2026 against the real Gemini API (`gemini-3.5-flash-lite`) and a real local MongoDB 8.2 (`mongod`, not Atlas). Each assignment README has a results table with the real answers and a link to each screenshot.

## Shared design

- **Rules in code, text from the model.** Calendar-day maths and the 30-day limit (01), count and rubric enums (02), approval state and 409 on repeat approval (03) are JavaScript. Every request is validated before any model call, and the server log proves the model was not invoked on 400/404.
- **Data is not instructions.** Profile fields, candidate answers, summaries and code excerpts are delimited in the prompt, tag-like strings inside them are neutralised, and the system prompt says they are data. This lowers risk; it does not make a model immune to injection.
- **Save only after success.** A provider error or empty answer is `502` and nothing is written; a database error is a controlled `500`. Upstream error text is logged (first line) and never sent to clients.
- **Injected model.** `createApp({ model })` takes any object with `invoke(messages)`, so the offline tests drive the real Express app and real MongoDB with a fake model.
- **No secrets in git.** `.env` stays untracked; `.env.example` has placeholders.

## What the live runs found

| Assignment | What happened | Handling |
| --- | --- | --- |
| 01, 02, 03 | The Gemini free-tier quota (429) returned `502` on some first attempts | Kept in the logs; scripts got a wait-and-retry; the failed first runs are noted in each log, not hidden |
| 01 | Plans split the 1.5 h/day correctly in about 8 sampled plans, but practice blocks were thin (0.2-0.3 h) | Day count and dates are enforced in code; the hours split is only checked on a sample (`budget-check.log`) |
| 02 | Beginner vs Advanced question sets differed, but partly because the two profiles used different topics | Stated in the README |
| 02 | Coding vs conceptual rubric on the same answer differed in focus, but the coding feedback skipped complexity and edge cases | Marked Partial |
| 01 | Empty model answer cannot be forced on real Gemini | Covered by offline tests only |

## Running an assignment

Requirements: Node.js 20 or newer, a Gemini API key, a MongoDB (local `mongod` or Docker `mongo:8`; tests use a temporary database on `mongodb://127.0.0.1:27017` or `MONGO_URI_TEST`).

```bash
cd week-2/02-interview-prep          # any assignment folder
cp .env.example .env                 # fill in GEMINI_API_KEY and MONGO_URI
npm install
npm test                             # needs a running MongoDB, no Gemini key
npm start                            # API
cd client && npm install && npm run dev   # React app
```

Screenshots named `NN-*.png` are renders of the real captured request and response (Postman is not installed here); `ui-NN-*.png` are real browser screenshots. The renderer is [`tools/evidence/`](../tools/evidence/).
