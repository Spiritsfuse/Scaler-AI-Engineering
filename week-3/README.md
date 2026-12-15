# Week 3 - Conversation Memory: Array, Map, React Chat State and MongoDB

One tutor, built as three separate milestones so each can be graded alone. The model is stateless; each milestone differs only in where the previous messages are kept and how they are sent back to the model.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

Brief: [AI Engineering Week 3 assignments](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/tree/main/assignments/week-3)

## Milestones

| # | Milestone | Brief | Port | Where history lives | Offline tests | Live run |
| --- | --- | --- | --- | --- | ---: | --- |
| 01 | [Memory-Enabled Tutor](01-memory-enabled-tutor/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/01-memory-enabled-tutor.md) | 4201 | Stateless, then one shared Array, then a Map by conversation id | 44 | 15 scenarios + 3-stage model-input trace |
| 02 | [Multi-Conversation Chat UI](02-multi-chat-frontend/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/02-multi-chat-frontend.md) | 4202 / 5302 | React state in the browser tab + the Map backend | 51 | 11 browser scenarios + 11 API requests |
| 03 | [Persistent Conversation Memory](03-persistent-conversation-memory/) | [brief](https://github.com/mrinal1224/L-D-AI-Engineering-2028-A/blob/main/assignments/week-3/03-persistent-conversation-memory.md) | 4203 | MongoDB `Conversation` and `Message` collections | 40 | 17 scenarios incl. restart and database outage |

Each folder is self-contained. 02 and 03 carry their own copy of the tutor back end (02 uses the milestone-1 Map design, 03 replaces the Map with MongoDB); 01 is the one to grade for the Array/Map memory itself. Live runs were made on 15 Dec 2026 with real Gemini (`gemini-3.5-flash-lite`); 03 used a real local MongoDB 8.2.

## Rules shared by all three

- Message order sent to the model: system prompt, matching history, then the current prompt exactly once.
- `conversationId` is 1-100 letters, digits, hyphens or underscores, and the prompt must be non-empty; both are checked before the model is called (400).
- The user and assistant messages are stored only after a successful non-empty answer. Provider failure is `502` and history is unchanged; in 03 a database failure is a controlled `500`.
- The conversation id partitions history. It is not authentication or ownership.

## Remaining limits (also in each README)

- RAM memory (01, 02) disappears on restart; MongoDB memory (03) does not.
- No authorization: anyone who knows an id can read or continue that conversation.
- Two concurrent turns on one id can interleave; there is no locking. The 03 two-message write is not atomic (standalone MongoDB, no transaction).
- History grows without bound. No sliding window, summary, RAG or embeddings, as the brief reserves them for later classes.
- Bonus not done: wiring the 03 history API into the 02 React list (the brief marks it optional).

## What the live runs found

| Milestone | What happened |
| --- | --- |
| 01 | Stage trace: the stateless follow-up got 2 messages and the model had no previous example; the shared Array leaked chat B's Python into chat A's answer; the Map kept them apart |
| 01, 02, 03 | Gemini free-tier quota (429) gave real `502`s on some first attempts; they stay in the logs and the scripts retry once |
| 01 | During the run a script from this folder hit port 4202 while 02's server was up (two stray lines in 02's server log, noted there); the ports of the failure instances were moved |
| 02 | While a reply is pending, switching, New Chat and Send are disabled; the reply is also routed by the captured id |

## Running an assignment

```bash
cd week-3/03-persistent-conversation-memory     # any folder
cp .env.example .env                            # GEMINI_API_KEY (03 also MONGO_URI)
npm install
npm test                                        # offline; 03 needs a running MongoDB
npm start
```

`ui-NN-*.png` are real Edge screenshots of the React app (02). Other `NN-*.png` are renders of the captured request and response, not Postman windows. The renderer is [`tools/evidence/`](../tools/evidence/).
