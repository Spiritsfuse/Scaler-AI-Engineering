import mongoose from "mongoose";
import { AIMessage } from "@langchain/core/messages";
import { createApp } from "../src/app.js";
import { connectDb, disconnectDb } from "../src/db.js";

export const GOOD_DRAFT = [
  "Criterion: Functionality",
  "Observations: The summary says the form submits to /api/signup.",
  "Missing evidence: No output of a run is supplied.",
  "Suggestion: Add a short demo transcript.",
  "",
  "Criterion: Validation",
  "Observations: The excerpt checks that the email contains an at sign.",
  "Missing evidence: Password rules are not shown.",
  "Suggestion: Validate password length.",
  "",
  "Overall: A reasonable start; supply more evidence.",
].join("\n");

export const RUBRIC_BODY = {
  title: "Signup form (mock rubric)",
  assignmentInstructions: "Build a signup endpoint with validation and clear error handling.",
  criteria: [
    { name: "Functionality", description: "The endpoint creates a user." },
    { name: "Validation", description: "Invalid input is rejected." },
  ],
};

/** The same synthetic submission everywhere; override fields per test. */
export const submissionBody = (rubricId, overrides = {}) => ({
  rubricId,
  projectName: "Signup demo",
  summary: "Express signup endpoint. The student reports that three manual checks passed.",
  codeExcerpt: "if (!email.includes('@')) return res.status(400).json({ error: 'bad email' });",
  ...overrides,
});

const MONGO_BASE = process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017";

/**
 * Starts the real Express app on a random port against a unique temporary database, with a fake model.
 * `behaviour(messages)` returns the fake model reply; every invoke() is recorded in `calls`.
 */
export async function startTestApp(behaviour = async () => new AIMessage(GOOD_DRAFT)) {
  const dbName = `w2_03_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await connectDb(`${MONGO_BASE.replace(/\/+$/, "")}/${dbName}`);
  } catch {
    throw new Error("Cannot reach MongoDB: start mongod or set MONGO_URI_TEST (e.g. mongodb://127.0.0.1:27017)");
  }

  const calls = [];
  const logs = [];
  const model = {
    async invoke(messages) {
      calls.push(messages);
      return behaviour(messages);
    },
  };
  const logger = { info: (m) => logs.push(m), error: (m) => logs.push(m), warn() {} };
  const server = await new Promise((resolve) => {
    const s = createApp({ model, modelName: "fake-model", logger }).listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(method, path, body, raw = false) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  }

  async function seed(overrides = {}) {
    const rubric = (await call("POST", "/api/rubrics", RUBRIC_BODY)).body;
    const submission = (await call("POST", "/api/submissions", submissionBody(rubric._id, overrides))).body;
    return { rubric, submission };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await disconnectDb();
  }

  return { call, seed, calls, logs, close, base };
}

export const humanText = (messages) => String(messages[1].content);
export const systemText = (messages) => String(messages[0].content);
