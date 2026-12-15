import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts the REAL server (src/server.js) as a child process and collects its console output.
 * `env` overrides are applied on top of the current environment (and .env, which dotenv loads
 * without overriding existing variables). Output is never echoed with secrets: the server never prints keys.
 */
export async function startServer({ port, env = {}, label }) {
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: projectDir,
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lines = [];
  let cursor = 0;
  const onData = (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach((l) => lines.push(l));
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);

  await waitForHealth(port, child, lines);
  return {
    label,
    port,
    base: `http://localhost:${port}`,
    allLines: () => [...lines],
    /** Server log lines produced since the previous call (waits briefly for the pipe to flush). */
    async takeNewLines() {
      await sleep(200);
      const fresh = lines.slice(cursor);
      cursor = lines.length;
      return fresh;
    },
    async stop() {
      if (child.exitCode !== null) return;
      const exited = new Promise((r) => child.once("exit", r));
      child.kill();
      await exited;
    },
  };
}

async function waitForHealth(port, child, lines) {
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) throw new Error(`server exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(`http://localhost:${port}/health`);
      // Only trust /health once OUR child printed its listening line (another process may own the port).
      if (res.ok && lines.some((l) => l.includes("listening on"))) return;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error(`server on port ${port} did not become healthy`);
}

/** JSON request helper that records status, duration and parsed body. */
export async function call(base, method, pathName, body) {
  const started = Date.now();
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = "";
  if (text !== "") {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: res.status, ms: Date.now() - started, body: parsed };
}

export const chat = (base, conversationId, prompt) => call(base, "POST", "/api/tutor/chat", { conversationId, prompt });
