/**
 * Drives the REAL UI (vite on 5202 + API on 4102) with Playwright (Edge, headless) and saves evidence/screenshots/ui-*.png.
 * Usage: node scripts/ui-shots.mjs
 */
import { launchBrowser } from "../../../tools/evidence/browser.mjs";

const UI = "http://localhost:5202";
const DIR = "evidence/screenshots";
const shot = (page, name) => page.screenshot({ path: `${DIR}/ui-${name}.png`, fullPage: true });

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });

// 1. Profile form (filled, before saving) and after saving.
await page.goto(`${UI}/#Profiles`);
await page.getByPlaceholder("Frontend Developer").fill("Data Analyst");
await page.locator("select").first().selectOption("Beginner");
await page.getByPlaceholder("JavaScript, React, browser APIs").fill("SQL, Excel, data visualisation");
await shot(page, "01-profile-form");
await page.getByRole("button", { name: "Create profile" }).click();
await page.getByText("Data Analyst").first().waitFor();
await shot(page, "02-profile-saved");

// 2. Practice: pick the Intermediate frontend profile, generate 5 questions (loading state, then result).
await page.goto(`${UI}/#Practice`);
const option = page.locator("option", { hasText: "Frontend Developer (Intermediate)" }).first();
await page.getByLabel("Profile").selectOption(await option.getAttribute("value"));
await page.getByRole("button", { name: "Generate questions" }).click();
await page.getByRole("button", { name: "Generating questions..." }).waitFor();
await shot(page, "03-loading");
await page.getByText("Question set").waitFor({ timeout: 60000 });
await shot(page, "04-generated-questions");

// 3. Answer a question and get feedback.
await page.getByRole("button", { name: "Answer question 2" }).click();
await page.getByLabel("Your answer").fill(
  "A closure is a function that keeps access to the variables of the scope it was created in, even after the outer function returned. Event handlers that capture large objects can keep them alive, which is how closures can cause memory leaks if listeners are never removed."
);
await page.getByRole("button", { name: "Get feedback" }).click();
await page.getByText("Feedback (saved)").waitFor({ timeout: 60000 });
await shot(page, "05-review-feedback");

// 4. History, then a full page reload: saved feedback must remain.
await page.goto(`${UI}/#History`);
await page.getByText("Your answer:").first().waitFor();
await page.reload();
await page.getByText("Your answer:").first().waitFor();
await shot(page, "06-history-after-reload");

// 5. Error state (real 400 from the API): 11 questions is outside 1-10.
await page.goto(`${UI}/#Practice`);
await page.getByLabel("Number of questions (1-10)").fill("11");
await page.getByRole("button", { name: "Generate questions" }).click();
await page.getByRole("alert").waitFor();
await shot(page, "07-error-state");

await browser.close();
