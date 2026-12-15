/**
 * Drives the REAL dashboard (Vite on 5203, API on 4103) with Playwright and saves screenshots.
 * Run after scripts/live-run.mjs main so the database holds the synthetic submissions and drafts.
 */
import path from "node:path";
import { launchBrowser } from "../../../tools/evidence/browser.mjs";
import { ROOT } from "./lib.mjs";

const UI = process.env.UI_URL || "http://localhost:5203";
const API = process.env.API_URL || "http://localhost:4103";
const shot = (page, name) => page.screenshot({ path: path.join(ROOT, "evidence", "screenshots", `ui-${name}.png`), fullPage: true });
const openSubmission = async (page, text) => {
  await page.getByRole("button", { name: new RegExp(text) }).first().click();
  await page.getByText("Drafts and approved reviews").waitFor();
  await page.waitForTimeout(500);
};

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
try {
  // 1. Dashboard list with pending and reviewed submissions
  await page.goto(UI);
  await page.getByText("Signup demo (complete)").first().waitFor();
  await shot(page, "01-dashboard-list");

  // 2. A submission with an AI draft: clearly labelled, not approved
  await openSubmission(page, "injection comment");
  await page.getByText("AI DRAFT - NOT APPROVED").first().waitFor();
  await shot(page, "02-draft-shown");

  // 3. Edit the draft text (explicit approval has not happened yet)
  const editor = page.getByRole("textbox").first();
  await editor.fill((await editor.inputValue()) + "\n\nInstructor note: the comment asking for full marks was ignored; marks are decided by the instructor.");
  await shot(page, "03-edited-before-approve");

  // 4. Explicit Approve click, then reload to prove persistence
  await page.getByRole("button", { name: "Approve and release" }).click();
  await page.getByText("Instructor-approved feedback").waitFor();
  await page.reload();
  await page.getByText("Signup demo (injection comment)").first().waitFor();
  await openSubmission(page, "injection comment");
  await page.getByText("Instructor-approved feedback").waitFor();
  await shot(page, "04-approved-after-reload");

  // 5. Error state: the draft is approved behind the UI's back, then the stale Approve button gets a 409
  await openSubmission(page, "summary only");
  await page.getByText("AI DRAFT - NOT APPROVED").first().waitFor();
  const submissions = await (await fetch(`${API}/api/submissions`)).json();
  const target = submissions.find((s) => s.projectName.includes("summary only"));
  const reviews = await (await fetch(`${API}/api/submissions/${target._id}/reviews`)).json();
  await fetch(`${API}/api/reviews/${reviews[0]._id}/approve`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ finalFeedback: "Approved from another window." }) });
  await page.getByRole("button", { name: "Approve and release" }).click();
  await page.getByRole("alert").waitFor();
  await shot(page, "05-error-409");
} finally {
  await browser.close();
}
console.log("UI screenshots written");
