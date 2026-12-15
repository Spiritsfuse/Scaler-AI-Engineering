/** Prints counts and the actual (synthetic) documents from MongoDB. Usage: node scripts/db-evidence.mjs "<label>" */
import path from "node:path";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { ROOT } from "./lib.mjs";

dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });
const label = process.argv[2] || "snapshot";
const clip = (s, n = 160) => (typeof s === "string" && s.length > n ? `${s.slice(0, n)}... [${s.length} chars]` : s);

function brief(doc) {
  const out = { ...doc };
  for (const key of ["summary", "codeExcerpt", "draftFeedback", "finalFeedback", "assignmentInstructions"]) if (key in out) out[key] = clip(out[key]);
  return out;
}

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
const db = mongoose.connection;
console.log(`=== ${label} @ ${new Date().toISOString()} (db: ${db.name}) ===`);
for (const name of ["rubrics", "submissions", "reviews"]) {
  const docs = await db.collection(name).find().sort({ createdAt: 1 }).toArray();
  console.log(`\n${name}: ${docs.length} document(s)`);
  if (name === "reviews") console.log(`  by status: ${JSON.stringify(Object.fromEntries(["draft", "approved"].map((s) => [s, docs.filter((d) => d.status === s).length])))}`);
  if (name === "submissions") console.log(`  by status: ${JSON.stringify(Object.fromEntries(["pending", "reviewed"].map((s) => [s, docs.filter((d) => d.status === s).length])))}`);
  for (const d of docs) console.log(JSON.stringify(brief(d)));
}
const indexes = await db.collection("reviews").indexes();
console.log(`\nreviews indexes: ${JSON.stringify(indexes.map((i) => ({ name: i.name, key: i.key, unique: i.unique, partial: i.partialFilterExpression })))}`);
await mongoose.disconnect();
