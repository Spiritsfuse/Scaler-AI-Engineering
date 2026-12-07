# Scaler AI Engineering - Course Assignments

Assignments for the AI Engineering course, one folder per week and one subfolder per assignment.

Author: Dhruv Sharma ([spiritsfuse](https://github.com/spiritsfuse))

## Repository layout

```
.
├── README.md                 <- this file: index of all weeks
└── week-N/
    ├── README.md             <- week overview, results and how to run
    └── NN-assignment-name/   <- one self-contained Node.js project per assignment
        ├── src/              <- application code
        ├── tests/            <- offline tests (node:test, fake model)
        ├── evidence/         <- Postman screenshots and terminal logs from real runs
        ├── requests.http     <- every tested request (VS Code REST Client format)
        ├── package.json
        ├── .env.example      <- placeholders only; real keys stay in an untracked .env
        ├── .gitignore
        └── README.md         <- setup, endpoint docs, design, acceptance results
```

Each assignment installs and runs on its own (`npm install`, `npm start`, `npm test`).
No API keys are committed anywhere in the history.

## Weeks

| Week | Topic | Folder |
| --- | --- | --- |
| 1 | LLM apps and agents with Gemini, LangChain, Tavily and custom tools | [week-1/](week-1/) |
