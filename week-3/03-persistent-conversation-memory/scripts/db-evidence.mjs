/**
 * Prints counts and the actual (synthetic) documents of the live database.
 *   node scripts/db-evidence.mjs "<label>"          append a snapshot to evidence/logs/db-evidence.log
 *   node scripts/db-evidence.mjs --drop              drop the live database first (start of a fresh run)
 * Also exports snapshot(label) for live-run.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Conversation } from "../src/models/Conversation.js";
import { Message } from "../src/models/Message.js";

dotenv.config({ quiet: true });
const logFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "evidence", "logs", "db-evidence.log");

const show = (doc) => JSON.stringify(doc, (_k, v) => (v instanceof Date ? v.toISOString() : v));

export async function readCounts() {
  const [conversations, messages] = await Promise.all([Conversation.countDocuments(), Message.countDocuments()]);
  return { conversations, messages };
}

export async function snapshot(label) {
  const lines = [`\n===== ${new Date().toISOString()}  ${label} =====`];
  const counts = await readCounts();
  lines.push(`counts: conversations=${counts.conversations} messages=${counts.messages}`);
  lines.push("conversations (updatedAt desc):");
  for (const c of await Conversation.find().sort({ updatedAt: -1 }).lean()) lines.push("  " + show(c));
  lines.push("messages (conversationId, createdAt, _id):");
  const messages = await Message.find().sort({ conversationId: 1, createdAt: 1, _id: 1 }).lean();
  for (const m of messages) lines.push("  " + show(m));
  const text = lines.join("\n");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, text + "\n");
  console.log(text);
  return counts;
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
  if (process.argv[2] === "--drop") {
    await mongoose.connection.dropDatabase();
    await Promise.all([Conversation.init(), Message.init()]);
    console.log(`dropped database ${mongoose.connection.name}`);
  } else {
    await snapshot(process.argv[2] ?? "snapshot");
  }
  await mongoose.disconnect();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
