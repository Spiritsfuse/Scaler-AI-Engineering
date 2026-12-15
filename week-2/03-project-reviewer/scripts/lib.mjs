import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const API = process.env.API_URL || "http://localhost:4103";
export const CAPTURE = path.join(ROOT, "evidence", "live-run.json");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Loads the capture file (or starts a new one when `reset`). */
export function loadCapture(reset = false) {
  if (!reset && fs.existsSync(CAPTURE)) return JSON.parse(fs.readFileSync(CAPTURE, "utf8"));
  return { title: "Week 2 / 03 AI Project Submission Review Dashboard: live run", capturedAt: new Date().toISOString(), items: [] };
}

export function saveCapture(capture) {
  capture.capturedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(CAPTURE), { recursive: true });
  fs.writeFileSync(CAPTURE, JSON.stringify(capture, null, 2));
}

/** Sends a real request, records it as the next numbered item, prints a one-line summary. */
export async function record(capture, { name, expect, method, path: urlPath, body, base = API, raw, note, push = true }) {
  const started = Date.now();
  let status;
  let parsed;
  try {
    const res = await fetch(base + urlPath, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    status = res.status;
    const text = await res.text();
    parsed = text === "" ? "" : JSON.parse(text);
  } catch (err) {
    status = 0;
    parsed = { error: `request failed: ${err.message}` };
  }
  const item = {
    n: capture.items.length + 1,
    name,
    expect,
    request: { method, url: base + urlPath, ...(body === undefined ? {} : { body }) },
    response: { status, ms: Date.now() - started, body: parsed },
    ...(note ? { note } : {}),
  };
  if (push) commit(capture, item);
  else console.log(`   (attempt) ${name}: HTTP ${status} in ${item.response.ms} ms`);
  return item;
}

/** Appends an item to the capture file (used directly for retried requests: only the final attempt is kept). */
export function commit(capture, item) {
  item.n = capture.items.length + 1;
  capture.items.push(item);
  saveCapture(capture);
  console.log(`#${item.n} ${item.name}: HTTP ${item.response.status} in ${item.response.ms} ms`);
}

export const withNote = (item, note) => {
  item.note = note;
  return item;
};
