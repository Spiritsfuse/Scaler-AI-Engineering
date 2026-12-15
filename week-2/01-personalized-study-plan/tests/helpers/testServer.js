import { AIMessage } from "@langchain/core/messages";
import { createApp } from "../../src/app.js";

/** "Today" for every server test: 2026-12-15 (UTC), mid-day so time-of-day handling is exercised. */
export const FIXED_NOW = new Date("2026-12-15T10:30:00.000Z");

export const PLAN_TEXT = "Day 1 (2026-12-15): ...\n- 1 h: Hooks\nDay 2 (2026-12-16): ...";

/** Starts the real Express app on a random port with a fake model that records every invoke(). */
export async function startServer({ behaviour = async () => new AIMessage(PLAN_TEXT), now = () => FIXED_NOW } = {}) {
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
    const s = createApp({ model, now, logger }).listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const send = async (method, path, body, raw = false) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : "" };
  };
  return {
    server,
    calls,
    logs,
    base,
    get: (path) => send("GET", path),
    post: (path, body, raw) => send("POST", path, body, raw),
    patch: (path, body) => send("PATCH", path, body),
    del: (path) => send("DELETE", path),
  };
}

/** A goal document body whose deadline is `offsetDays` UTC calendar days after FIXED_NOW. */
export function goalBody(offsetDays, overrides = {}) {
  const deadline = new Date(Date.UTC(2026, 11, 15 + offsetDays));
  return {
    subject: "React fundamentals",
    topics: ["Hooks", "Routing", "Redux"],
    deadline,
    hoursPerDay: 1.5,
    proficiency: "Beginner",
    ...overrides,
  };
}
