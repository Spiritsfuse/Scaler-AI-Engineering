/**
 * Advisory check of the generated plans in evidence/live-run.json: sums the "- N h:" lines per "Day N" section and compares
 * with hoursPerDay and the total budget. This is a reading aid for the manual review, NOT something the API enforces.
 * Usage: node scripts/budget-check.mjs [hoursPerDay=1.5]   (appends to evidence/logs/budget-check.log)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence");
const hoursPerDay = Number(process.argv[2] ?? 1.5);
const live = JSON.parse(fs.readFileSync(path.join(root, "live-run.json"), "utf8"));

export function sumHoursPerDay(text) {
  const days = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*Day\s+\d+/i.test(line)) days.push(0);
    const m = line.match(/^\s*[-*]?\s*(\d+(?:\.\d+)?)\s*h\b/i);
    if (m && days.length > 0) days[days.length - 1] += Number(m[1]);
  }
  return days.map((h) => Math.round(h * 100) / 100);
}

const lines = [`# budget check ${new Date().toISOString()} (advisory; hoursPerDay=${hoursPerDay})`];
for (const item of live.items) {
  const body = item.response.body;
  if (item.response.status !== 200 || typeof body?.days !== "number") continue;
  const perDay = sumHoursPerDay(body.generatedPlan);
  const total = Math.round(perDay.reduce((a, b) => a + b, 0) * 100) / 100;
  const overDays = perDay.filter((h) => h > hoursPerDay + 1e-9).length;
  lines.push(
    `#${item.n} ${item.name}: API days=${body.days} budget=${body.availableHours} h | headings found=${perDay.length} | per day=[${perDay.join(", ")}] | total=${total} h | days over limit=${overDays} | total within budget=${total <= body.availableHours + 1e-9}`
  );
}
fs.appendFileSync(path.join(root, "logs", "budget-check.log"), `${lines.join("\n")}\n\n`);
console.log(lines.join("\n"));
