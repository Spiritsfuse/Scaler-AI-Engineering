/**
 * Prints (and appends to evidence/logs/db-evidence.log) real MongoDB counts and documents.
 * Usage: node scripts/db-evidence.mjs "<label saying which step this follows>"
 * Also exported as snapshot(label) for scripts/live-run.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import StudyGoal from "../src/models/StudyGoal.js";
import StudyPlan from "../src/models/StudyPlan.js";

dotenv.config({ quiet: true });
const logFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "logs", "db-evidence.log");
const clip = (text, n = 140) => (text.length > n ? `${text.slice(0, n)}... [${text.length} chars]` : text);

export async function snapshot(label) {
  const owns = mongoose.connection.readyState === 0;
  if (owns) await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
  const [goals, plans] = await Promise.all([StudyGoal.find().sort({ createdAt: 1 }).lean(), StudyPlan.find().sort({ createdAt: 1 }).lean()]);
  const lines = [
    `===== ${new Date().toISOString()} | ${label} | db=${mongoose.connection.name} =====`,
    `studygoals: ${goals.length}   studyplans: ${plans.length}`,
    ...goals.map((g) => `  goal ${g._id} "${g.subject}" deadline=${g.deadline.toISOString().slice(0, 10)} hoursPerDay=${g.hoursPerDay} updatedAt=${g.updatedAt.toISOString()}`),
    ...plans.map((p) => `  plan ${p._id} goalId=${p.goalId} source=${p.source} title="${p.title}" draftKey=${p.draftKey ? `${p.draftKey.slice(0, 12)}...` : "-"} generatedPlan="${clip(p.generatedPlan.replace(/\s+/g, " "))}"`),
    "",
  ];
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, `${lines.join("\n")}\n`);
  if (owns) await mongoose.disconnect();
  return { goals: goals.length, plans: plans.length, text: lines.join("\n") };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  snapshot(process.argv[2] ?? "manual snapshot").then(
    (s) => console.log(s.text),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}
