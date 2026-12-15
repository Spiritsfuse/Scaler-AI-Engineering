/**
 * Seeds the synthetic React goal from the brief: topics Hooks, Routing, Redux; deadline = today (UTC) + 4 days;
 * 1.5 h/day; Beginner. Re-running refreshes the deadline of the same seed goal instead of duplicating it.
 * Usage: node scripts/seed.mjs   (reads MONGO_URI from .env)
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import StudyGoal from "../src/models/StudyGoal.js";
import { utcDayStart } from "../src/lib/planningWindow.js";

dotenv.config({ quiet: true });

const DAY_MS = 86_400_000;
const SEED_SUBJECT = "React (synthetic seed)";

export function seedGoalFields(now = new Date()) {
  return {
    subject: SEED_SUBJECT,
    topics: ["Hooks", "Routing", "Redux"],
    deadline: new Date(utcDayStart(now) + 4 * DAY_MS),
    hoursPerDay: 1.5,
    proficiency: "Beginner",
    status: "active",
  };
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error("Set MONGO_URI in .env");
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
  const fields = seedGoalFields();
  const goal = await StudyGoal.findOneAndUpdate({ subject: SEED_SUBJECT }, fields, { upsert: true, new: true, setDefaultsOnInsert: true });
  console.log(`Seeded goal ${goal._id} deadline=${goal.deadline.toISOString().slice(0, 10)} hoursPerDay=${goal.hoursPerDay} db=${mongoose.connection.name}`);
  await mongoose.disconnect();
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
