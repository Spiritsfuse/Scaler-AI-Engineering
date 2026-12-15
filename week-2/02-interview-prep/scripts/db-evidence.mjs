/**
 * Prints real MongoDB counts and documents for this assignment.
 * Usage: node --env-file=.env scripts/db-evidence.mjs "<label saying which step this follows>"
 */
import mongoose from "mongoose";
import { InterviewProfile } from "../src/models/InterviewProfile.js";
import { PracticeSet } from "../src/models/PracticeSet.js";
import { AnswerReview } from "../src/models/AnswerReview.js";

const label = process.argv[2] ?? "(no label)";
const clip = (s, n = 160) => (s.length > n ? `${s.slice(0, n)}...` : s);

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
const [profiles, sets, reviews] = await Promise.all([
  InterviewProfile.find().sort({ _id: 1 }).lean(),
  PracticeSet.find().sort({ _id: 1 }).lean(),
  AnswerReview.find().sort({ _id: 1 }).lean(),
]);

console.log(`\n===== DB EVIDENCE: ${label} (${new Date().toISOString()}) =====`);
console.log(`database: ${mongoose.connection.name}`);
console.log(`counts: InterviewProfile=${profiles.length} PracticeSet=${sets.length} AnswerReview=${reviews.length}`);
for (const p of profiles) console.log(`profile ${p._id} | ${p.role} | ${p.experienceLevel} | ${p.topics.join(", ")}`);
for (const s of sets) console.log(`practiceSet ${s._id} | profileId=${s.profileId} | count=${s.questionCount} | ${clip(s.questionsText.replace(/\n/g, " / "))}`);
for (const r of reviews) {
  console.log(`review ${r._id} | profileId=${r.profileId} | rubric=${r.rubric} | q="${clip(r.question, 60)}" | feedback: ${clip(r.feedback.replace(/\n/g, " / "), 200)}`);
}
await mongoose.disconnect();
