import mongoose from "mongoose";
import { AIMessage } from "@langchain/core/messages";
import { createApp } from "../src/app.js";
import { Conversation } from "../src/models/Conversation.js";
import { Message } from "../src/models/Message.js";

export const silentLogger = { info() {}, error() {}, warn() {} };

/** Connects to a unique temporary database (dropped by `dropTestDatabase`). */
export async function connectTestDatabase() {
  const base = process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017";
  const dbName = `w3_03_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await mongoose.connect(base, { dbName, serverSelectionTimeoutMS: 3000 });
  } catch {
    throw new Error("MongoDB is not reachable: start mongod or set MONGO_URI_TEST (e.g. mongodb://127.0.0.1:27017)");
  }
  await Promise.all([Conversation.init(), Message.init()]);
}

export async function dropTestDatabase() {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

/** Starts the real app on a random port with a fake model that records every invoke() input. */
export async function startServer(behaviour = async () => new AIMessage("fake answer")) {
  const calls = [];
  const logs = [];
  const model = {
    async invoke(messages) {
      calls.push(messages);
      return behaviour(messages, calls.length);
    },
  };
  const logger = { info: (m) => logs.push(m), error: (m) => logs.push(m), warn() {} };
  const server = await new Promise((resolve) => {
    const s = createApp({ model, logger }).listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, raw = false) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return {
    server,
    calls,
    logs,
    chat: (body, raw) => call("POST", "/api/tutor/chat", body, raw),
    get: (path) => call("GET", path),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** `[{type, content}]` view of what the model received. */
export const seen = (messages) => messages.map((m) => ({ type: m.getType(), content: String(m.content) }));
