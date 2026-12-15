# Scaler AI Engineering - Course Assignments

Assignments for the AI Engineering course, one folder per week and one subfolder per assignment.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Repository layout

```
.
├── README.md                 <- this file: index of all weeks
├── tools/evidence/           <- renders captured live runs into screenshots and a Postman collection
└── week-N/
    ├── README.md             <- week overview, results and how to run
    └── NN-assignment-name/   <- one self-contained Node.js project per assignment
        ├── src/              <- application code (API)
        ├── client/           <- React + Vite app (only where the brief needs a UI)
        ├── tests/            <- offline tests (node:test, fake model)
        ├── evidence/         <- screenshots, terminal logs and database logs from real runs
        ├── requests.http     <- every tested request (VS Code REST Client format)
        ├── package.json
        ├── .env.example      <- placeholders only; real keys stay in an untracked .env
        ├── .gitignore
        └── README.md         <- setup, endpoint docs, design, acceptance results
```

Each assignment installs and runs on its own (`npm install`, `npm start`, `npm test`). Weeks 2 and 3 also need a MongoDB (local `mongod` or Docker `mongo:8`) for the database-backed assignments and their tests.
No API keys are committed anywhere in the history.

## Weeks

| Week | Topic | Assignments | Status | Folder |
| --- | --- | --- | --- | --- |
| 1 | LLM apps and agents with Gemini, LangChain, Tavily and custom tools | 6 | All acceptance cases and bonuses run live; 202 offline tests pass | [week-1/](week-1/) |
| 2 | Full-stack AI apps: dynamic prompts, MongoDB persistence, AI workflows (MERN) | 3 | All acceptance cases and bonuses run live against Gemini and MongoDB; 221 offline tests pass | [week-2/](week-2/) |
| 3 | Conversation memory: Array/Map, React multi-chat state, MongoDB persistence (3 milestones) | 3 | All acceptance cases run live; bonus UI-to-history wiring not done; 135 offline tests pass | [week-3/](week-3/) |

## Week 1 at a glance

| # | Assignment | What it does |
| --- | --- | --- |
| 01 | [Customer Support Assistant](week-1/01-customer-support/) | Drafts policy-grounded support replies in three tones with the native Gemini SDK |
| 02 | [Interview Feedback System](week-1/02-interview-evaluator/) | Scores interview answers 0-10 with feedback, using LangChain `llm.invoke()` |
| 03 | [Career Research Assistant](week-1/03-career-research/) | Agent researches the job market with Tavily and builds a grounded N-week roadmap |
| 04 | [University Helpdesk Agent](week-1/04-university-helpdesk/) | Agent answers policy questions only from a custom lookup tool |
| 05 | [Smart Expense Assistant](week-1/05-expense-assistant/) | Agent answers spending questions; all maths and write permission enforced in code |
| 06 | [Shopping Advisor](week-1/06-shopping-advisor/) | Agent combines catalogue tools with web price research and verified links |

Results, evidence and run instructions: [week-1/README.md](week-1/README.md).

## Week 2 at a glance

| # | Assignment | What it does |
| --- | --- | --- |
| 01 | [Personalized Study Plan Generator](week-2/01-personalized-study-plan/) | StudyPilot extension: preview a day-wise plan without saving, confirm it with a stale-goal check |
| 02 | [AI Interview Preparation Workspace](week-2/02-interview-prep/) | Saved profiles, generated question sets, rubric-based answer reviews stored in MongoDB |
| 03 | [AI Project Submission Reviewer](week-2/03-project-reviewer/) | Rubric-grounded draft reviews that an instructor edits and explicitly approves |

Results, evidence and run instructions: [week-2/README.md](week-2/README.md).

## Week 3 at a glance

| # | Milestone | What it does |
| --- | --- | --- |
| 01 | [Memory-Enabled Tutor](week-3/01-memory-enabled-tutor/) | Stateless, then a shared Array (shows the leak), then a Map per conversation id |
| 02 | [Multi-Conversation Chat UI](week-3/02-multi-chat-frontend/) | React New Chat and chat switching with a UUID per conversation |
| 03 | [Persistent Conversation Memory](week-3/03-persistent-conversation-memory/) | Conversation and Message collections, history API, memory that survives a restart |

Results, evidence and run instructions: [week-3/README.md](week-3/README.md).

## Where the evidence is

Every assignment folder has `evidence/screenshots/` (Week 1: Postman, one per request; Weeks 2 and 3: renders of the captured live request and response, plus real browser screenshots named `ui-*` where there is a React UI), `evidence/logs/live-run.log` (terminal log; Weeks 2 and 3 add `db-evidence.log` with the real MongoDB documents) and `evidence/postman_collection.json`. Each assignment README links every screenshot from its results table.
