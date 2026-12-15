/** node scripts/show-history.mjs <conversationId> : prints DB documents -> {role,content} -> model messages. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { inspectHistory } from "../src/services/history.js";

dotenv.config({ quiet: true });
await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
const view = await inspectHistory(process.argv[2], "<the new prompt>");
console.log("1) lean documents from MongoDB:\n" + JSON.stringify(view.rawDocuments, null, 2));
console.log("\n2) after .select('role content') mapping:\n" + JSON.stringify(view.entries, null, 2));
console.log("\n3) messages sent to the model:\n" + JSON.stringify(view.modelMessages, null, 2));
await mongoose.disconnect();
