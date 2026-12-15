import mongoose from "mongoose";
import { createApp } from "../src/app.js";

export const MONGO_BASE = process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017";

export const GOOD_QUESTIONS = (n) =>
  Array.from({ length: n }, (_, i) => `${i + 1}. Question number ${i + 1} about JavaScript?`).join("\n");

export const GOOD_FEEDBACK = [
  "Verdict: Partially correct",
  "Correctness: The definition is incomplete.",
  "Missing concepts: Lexical scope.",
  "Reasoning: The explanation skips why variables stay alive.",
  "Improvement: Add a counter example showing retained state.",
].join("\n");

/** Connects to a unique temporary database; fails with a clear message when mongod is unreachable. */
export async function connectTestDb() {
  const dbName = `w2_02_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await mongoose.connect(`${MONGO_BASE.replace(/\/$/, "")}/${dbName}`, { serverSelectionTimeoutMS: 2500 });
  } catch {
    throw new Error("MongoDB is not reachable: start mongod or set MONGO_URI_TEST");
  }
  return dbName;
}

export async function dropTestDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

/** Starts the real Express app on a random port with a fake model that records every invoke(). */
export async function startServer(behaviour) {
  const calls = [];
  const model = {
    async invoke(messages) {
      calls.push(messages);
      return behaviour(messages);
    },
  };
  const logs = [];
  const logger = { info: (m) => logs.push(m), error: (m) => logs.push(m), warn() {} };
  const server = await new Promise((resolve) => {
    const s = createApp({ model, logger }).listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, raw = false) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return {
    server,
    calls,
    logs,
    post: (path, body, raw) => call("POST", path, body, raw),
    get: (path) => call("GET", path),
    close: () => server.close(),
  };
}

export const validProfile = {
  role: "Frontend Developer",
  experienceLevel: "Intermediate",
  topics: ["JavaScript", "React", "browser APIs"],
};
