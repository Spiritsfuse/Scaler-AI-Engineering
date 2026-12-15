/**
 * Drives the REAL UI (Vite on 5201 -> API on 4101) with Playwright/Edge and saves evidence/screenshots/ui-NN-*.png.
 * Needs the API, vite and the goals created by scripts/live-run.mjs. It creates two extra synthetic goals.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "../../../tools/evidence/browser.mjs";

const UI = process.env.UI ?? "http://localhost:5201";
const API = process.env.API ?? "http://localhost:4101";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "screenshots");
const DAY = 86_400_000;
const deadline = (offset) => new Date(Math.floor(Date.now() / DAY) * DAY + offset * DAY).toISOString().slice(0, 10);

async function api(method, url, body) {
  const res = await fetch(`${API}${url}`, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return res.json();
}
const goalBody = (subject) => ({ subject, topics: ["Hooks", "Routing", "Redux"], deadline: deadline(4), hoursPerDay: 1.5, proficiency: "Beginner" });

const demo = await api("POST", "/api/goals", goalBody("UI demo goal (synthetic)"));
const staleGoal = await api("POST", "/api/goals", goalBody("UI stale-preview goal (synthetic)"));
const goals = await api("GET", "/api/goals");
const pastGoal = goals.find((g) => g.subject === "Synthetic goal past deadline");

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: true });
const pick = (subject) => page.getByLabel("Study goal").first().selectOption({ label: subject });

await page.goto(UI);
await page.getByRole("button", { name: "Plans" }).click();

// 1-3: loading -> preview -> confirmed
await pick("UI demo goal (synthetic)");
await page.getByRole("button", { name: "Preview plan" }).click();
await page.getByText("Generating your plan").waitFor();
await shot("ui-01-loading.png");
await page.getByTestId("preview-meta").waitFor({ timeout: 60_000 });
await shot("ui-02-preview.png");
await page.getByRole("button", { name: "Confirm and save" }).click();
await page.getByText(/Saved as/).waitFor();
await shot("ui-03-confirmed.png");
console.log("ui-01..03 captured; confirmed state shows saved plan card:", await page.getByText("AI Study Plan: UI demo goal").count() > 0);

// reset on goal change: switching goals drops the preview
await pick("UI stale-preview goal (synthetic)");
console.log("preview cleared after goal switch:", (await page.getByTestId("preview-meta").count()) === 0);

// 4: stale preview -> 409 (goal edited out-of-band after the preview, like in another tab)
await page.getByRole("button", { name: "Preview plan" }).click();
await page.getByTestId("preview-meta").waitFor({ timeout: 60_000 });
await api("PATCH", `/api/goals/${staleGoal._id}`, { hoursPerDay: 2 });
await page.getByRole("button", { name: "Confirm and save" }).click();
await page.getByRole("alert").filter({ hasText: "edited after this preview" }).waitFor();
await shot("ui-04-stale-409.png");
console.log("stale 409 message shown; confirm disabled:", await page.getByRole("button", { name: "Confirm and save" }).isDisabled());

// 5: error state (past deadline -> 400 from the API, model never called)
await pick("Synthetic goal past deadline");
await page.getByRole("button", { name: "Preview plan" }).click();
await page.getByRole("alert").filter({ hasText: "Could not generate a plan" }).waitFor();
await shot("ui-05-error.png");
console.log("error state captured for goal", pastGoal?._id);

await browser.close();
