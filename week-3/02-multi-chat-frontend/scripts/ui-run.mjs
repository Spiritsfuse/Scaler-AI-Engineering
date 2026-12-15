/**
 * Drives the REAL React UI in Microsoft Edge (Playwright) against the REAL API and real Gemini.
 * Records the requests the PAGE actually sent (page.on('request')) into evidence/logs/network-trace.log
 * and saves screenshots evidence/screenshots/ui-NN-*.png.
 *
 * Needs: API on 4202 + Vite on 5302 (normal) and API on 4212 (invalid key) + Vite on 5312 (failure demo).
 * Usage: node scripts/ui-run.mjs            (full run)
 *        FAILURE_ONLY=1 SHOT_START=13 node scripts/ui-run.mjs   (only the 502 scenario, numbering continues)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "../../../tools/evidence/browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shots = path.join(root, "evidence", "screenshots");
const traceFile = path.join(root, "evidence", "logs", "network-trace.log");
const UI = process.env.UI_URL || "http://localhost:5302";
const BAD_UI = process.env.BAD_UI_URL || "http://localhost:5312";
const API = process.env.API_URL || "http://localhost:4202";
const REPLY_TIMEOUT = 90_000;

fs.mkdirSync(shots, { recursive: true });
const out = [];
const log = (line) => {
  out.push(line);
  console.log(line);
};
const stamp = () => new Date().toISOString();
const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok });
  log(`    CHECK ${ok ? "PASS" : "FAIL"}: ${name}${detail ? ` (${detail})` : ""}`);
}
const step = (title) => log(`\n--- ${title}`);

// SHOT_START lets a partial re-run (FAILURE_ONLY=1) continue the numbering of the full run.
let shotNo = Number(process.env.SHOT_START || 0);
async function shot(page, name) {
  shotNo += 1;
  const file = `ui-${String(shotNo).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: path.join(shots, file) });
  log(`    screenshot evidence/screenshots/${file}`);
}

/** Records every /api/tutor request the page sends, and its response status. */
function attachTrace(page, label) {
  const seen = [];
  const started = new Map();
  page.on("request", (req) => {
    if (!req.url().includes("/api/tutor/")) return;
    let body = "";
    try {
      body = req.postData() ? JSON.parse(req.postData()) : "";
    } catch {
      body = req.postData();
    }
    const entry = { method: req.method(), url: new URL(req.url()).pathname, body, id: body?.conversationId ?? req.url().split("/").pop() };
    seen.push(entry);
    started.set(req, Date.now());
    const text = body ? ` conversationId=${body.conversationId} prompt=${JSON.stringify(body.prompt)}` : "";
    log(`  [${label}] REQUEST  ${entry.method} ${entry.url}${text}`);
  });
  page.on("response", (res) => {
    const req = res.request();
    if (!started.has(req)) return;
    log(`  [${label}] RESPONSE ${res.status()} ${req.method()} ${new URL(res.url()).pathname} (${Date.now() - started.get(req)} ms)`);
  });
  return seen;
}

const entries = (page) => page.locator(".entry");
const activeId = async (page) => (await page.locator("code.conv-id").textContent()).trim();
const transcriptTexts = (page) => page.locator(".entry p").allTextContents();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Types and sends once; waits until the user entry and the reply (or error) entry both exist. */
async function askOnce(page, text) {
  const before = await entries(page).count();
  await page.locator("#prompt").fill(text);
  await page.locator("#prompt").press("Enter");
  await page.waitForFunction((n) => document.querySelectorAll(".entry").length >= n + 2, before, { timeout: REPLY_TIMEOUT });
  const last = entries(page).last();
  const isError = (await last.getAttribute("class")).includes("entry-error");
  return { isError, text: (await last.locator("p").textContent()).trim() };
}

/**
 * Sends a message. With expectReply, a provider error (free-tier quota 429 shown as 502) is retried up to 3 times
 * after a pause and each retry is logged, so a rate limit does not invalidate the scenario but is never hidden.
 */
async function ask(page, text, { expectReply = true } = {}) {
  await sleep(1500);
  let result = await askOnce(page, text);
  for (let retry = 1; expectReply && result.isError && retry <= 3; retry += 1) {
    log(`    RETRY ${retry}/3 after an error entry (${JSON.stringify(result.text)}); waiting 25 s (provider rate limit)`);
    await sleep(25_000);
    result = await askOnce(page, text);
  }
  if (expectReply) check(`reply to "${text.slice(0, 40)}" is an assistant entry`, !result.isError);
  return result.text;
}

async function probeApi(label, id, prompt) {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`${API}/api/tutor/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: id, prompt }),
    });
    const data = await res.json();
    log(`  [${label}] API PROBE (node fetch, NOT the page) POST /api/tutor/chat conversationId=${id} prompt=${JSON.stringify(prompt)} -> ${res.status} ${JSON.stringify(data.response ?? data)}`);
    if (res.status === 200 || attempt >= 3) return res.status === 200 ? data.response : "";
    log("    RETRY after provider error; waiting 25 s");
    await sleep(25_000);
  }
}

async function mainFlow(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const seen = attachTrace(page, "ui");
  await page.goto(UI);
  await page.waitForSelector("code.conv-id");

  step("1. Initial page: one blank chat, ID created by the lazy initializer");
  const idA = await activeId(page);
  check("initial chat has a UUID", /^[0-9a-f-]{36}$/.test(idA), idA);
  check("no requests sent just by loading the page", seen.length === 0);
  await shot(page, "initial-blank-chat");

  step("2. Empty input is blocked");
  check("Send button is disabled for empty input", await page.getByRole("button", { name: "Send" }).isDisabled());
  await page.locator("#prompt").press("Enter");
  await page.locator("#prompt").fill("   ");
  await page.locator("#prompt").press("Enter");
  check("hint shown for blank submit", (await page.locator(".hint").textContent()).includes("Type a message first"));
  check("no request sent for empty/whitespace input", seen.length === 0);
  await shot(page, "empty-input-blocked");
  await page.locator("#prompt").fill("");

  step("3. Chat A: two messages must carry the SAME conversationId");
  const q1 = "For this test remember my secret word: PELICAN-42. Now explain a JavaScript closure in one sentence.";
  const sendPromise = ask(page, q1);
  await page.waitForSelector(".loading", { timeout: 5000 }).catch(() => {});
  const wasLoading = await page.locator(".loading").count();
  if (wasLoading) await shot(page, "loading-chat-a");
  check("loading indicator shown while the request is pending", wasLoading === 1);
  await sendPromise;
  const a2 = await ask(page, "What was my secret word? Reply with the word and one short closure example.");
  const aRequests = seen.filter((r) => r.method === "POST");
  check("two POSTs sent for chat A", aRequests.length === 2);
  check("both requests carry the same UUID", aRequests[0].body.conversationId === aRequests[1].body.conversationId);
  check("that UUID equals the one shown in the UI", aRequests[0].body.conversationId === idA);
  check("chat A recalls its own secret word (memory works)", /PELICAN-42/i.test(a2), a2.slice(0, 80));
  check("chat title taken from the first message (no LLM)", (await page.locator(".chat-item.active .chat-title").textContent()).startsWith("For this test remember"));
  await shot(page, "chat-a-two-messages");

  step("4. New Chat B: new UUID, blank transcript");
  await page.getByRole("button", { name: "+ New Chat" }).click();
  const idB = await activeId(page);
  check("B has a different UUID", idB !== idA, idB);
  check("B transcript is blank", (await entries(page).count()) === 0);
  check("sidebar lists two chats", (await page.locator(".chat-item").count()) === 2);
  await shot(page, "new-chat-b-blank");

  step("5. Question in B that refers only to A: no A history supplied");
  const b1 = await ask(page, "What was the secret word I told you earlier?");
  const bReq = seen.filter((r) => r.method === "POST").at(-1);
  check("request used B's UUID", bReq.body.conversationId === idB);
  check("B's answer does NOT contain A's secret word", !/PELICAN/i.test(b1), b1.slice(0, 120));
  await shot(page, "chat-b-no-access-to-a");

  step("6. Attempt to switch / New Chat while a request is loading");
  await page.locator("#prompt").fill("In one sentence, what is React state?");
  const before = seen.length;
  await page.locator("#prompt").press("Enter");
  await page.waitForSelector(".loading", { timeout: 5000 });
  const itemA = page.locator(".chat-item").first();
  check("chat list buttons are disabled while pending", await itemA.isDisabled());
  check("New Chat button is disabled while pending", await page.getByRole("button", { name: "+ New Chat" }).isDisabled());
  check("textarea and Send are disabled while pending", (await page.locator("#prompt").isDisabled()) && (await page.getByRole("button", { name: "Sending..." }).isDisabled()));
  await itemA.click({ force: true, timeout: 2000 }).catch(() => {});
  await page.getByRole("button", { name: "+ New Chat" }).click({ force: true, timeout: 2000 }).catch(() => {});
  check("still on chat B after the forced click attempts", (await activeId(page)) === idB);
  check("still two chats (no New Chat created)", (await page.locator(".chat-item").count()) === 2);
  log(`    (forced clicks on the disabled controls produced no extra request: ${seen.length - before} request since sending)`);
  await shot(page, "switch-blocked-while-loading");
  await page.waitForFunction(() => document.querySelectorAll(".entry-assistant").length >= 2, null, { timeout: REPLY_TIMEOUT });
  check("reply landed in chat B", (await entries(page).count()) === 4);

  step("7. Switch back to A: transcript restored, follow-up uses A's UUID");
  await page.locator(".chat-item").first().click();
  check("active chat is A again", (await activeId(page)) === idA);
  check("A transcript restored (4 entries)", (await entries(page).count()) === 4);
  await shot(page, "switched-back-to-a");
  const a3 = await ask(page, "Reply with only my secret word.");
  const aFollow = seen.filter((r) => r.method === "POST").at(-1);
  check("follow-up used A's UUID", aFollow.body.conversationId === idA);
  check("A still remembers PELICAN-42", /PELICAN-42/i.test(a3), a3.slice(0, 80));
  await shot(page, "chat-a-followup");

  step("8. Refresh: the local chat list disappears (no persistence)");
  await page.reload();
  await page.waitForSelector("code.conv-id");
  const idAfter = await activeId(page);
  check("only one blank chat after refresh", (await page.locator(".chat-item").count()) === 1 && (await entries(page).count()) === 0);
  check("a brand new UUID was created", idAfter !== idA && idAfter !== idB, idAfter);
  const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }));
  check("nothing stored in localStorage/sessionStorage", storage.local === 0 && storage.session === 0);
  await shot(page, "after-refresh-list-gone");
  const serverStillKnowsA = await probeApi("probe", idA, "What was my secret word? If you have no record say so.");
  check("server RAM still holds A's history even though the UI forgot it", /PELICAN-42/i.test(serverStillKnowsA), serverStillKnowsA.slice(0, 80));

  return { page, seen, idA, idAfter };
}

async function deleteFlow(page, seen, idX) {
  step("9. Bonus: local-only removal vs delete on the server");
  await ask(page, "Remember the word MANGO-7. Just say OK.");
  await page.getByRole("button", { name: "+ New Chat" }).click();
  const idY = await activeId(page);
  await ask(page, "Remember the word KIWI-9. Just say OK.");
  await shot(page, "two-chats-before-delete");

  const mark = seen.length;
  await page.getByRole("button", { name: "Remove from list" }).click();
  check("Y removed from the list", (await page.locator(".chat-item").count()) === 1);
  check("local-only removal sent NO request", seen.length === mark);
  const stillY = await probeApi("probe", idY, "What word did I ask you to remember? Answer with the word only, or say you have no record.");
  check("server still remembers the locally removed chat Y", /KIWI-9/i.test(stillY), stillY.slice(0, 60));
  await shot(page, "after-remove-from-list-only");

  await page.getByRole("button", { name: "Delete + forget on server" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".chat-item").length === 1 && document.querySelector(".chat-item .chat-title")?.textContent === "New chat", null, { timeout: 15000 });
  const del = seen.at(-1);
  check("delete sent DELETE for the selected UUID", del.method === "DELETE" && del.id === idX, `${del.method} ${del.url}`);
  const forgot = await probeApi("probe", idX, "What word did I ask you to remember? Answer with the word only, or say you have no record.");
  check("server forgot chat X after DELETE", !/MANGO/i.test(forgot), forgot.slice(0, 80));
  await shot(page, "after-delete-and-forget");
}

async function failureFlow(browser) {
  step("10. Backend failure: UI pointed at an API instance with an invalid key (real Gemini rejection -> 502)");
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const seen = attachTrace(page, "ui-bad-api");
  await page.goto(BAD_UI);
  await page.waitForSelector("code.conv-id");
  const reply = await ask(page, "Hello, are you there?", { expectReply: false });
  check("error entry is visible", (await page.locator(".entry-error").count()) === 1, reply);
  check("NO assistant entry was fabricated", (await page.locator(".entry-assistant").count()) === 0);
  check("error text does not leak upstream details", !/key|api[_ ]?key|invalid/i.test(reply));
  check("composer usable again after the failure", await page.locator("#prompt").isEnabled());
  check("one POST was sent", seen.length === 1);
  await shot(page, "backend-502-error-visible");
  await page.close();
}

const browser = await launchBrowser();
try {
  out.push(`\n==================== UI RUN ${stamp()} ====================`);
  log("Real Edge + real UI (Vite) + real API + real Gemini. Requests below are what page.on('request') saw.");
  if (!process.env.FAILURE_ONLY) {
    const { page, seen, idAfter } = await mainFlow(browser);
    await deleteFlow(page, seen, idAfter);
  }
  await failureFlow(browser);
} finally {
  await browser.close();
  const failed = checks.filter((c) => !c.ok);
  log(`\nSUMMARY: ${checks.length - failed.length}/${checks.length} checks passed${failed.length ? `; FAILED: ${failed.map((c) => c.name).join(" | ")}` : ""}`);
  fs.appendFileSync(traceFile, out.join("\n") + "\n");
}
