import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import StudyPlan from "../../src/models/StudyPlan.js";

const BASE = process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017";

/** Connects to a throw-away database with a unique name; dropped by disposeTestDb(). */
export async function connectTestDb() {
  const name = `w2_01_test_${randomBytes(4).toString("hex")}`;
  try {
    await mongoose.connect(`${BASE.replace(/\/$/, "")}/${name}`, { serverSelectionTimeoutMS: 3000 });
  } catch {
    throw new Error("MongoDB is not reachable: start mongod (or Docker `mongo:8`) or set MONGO_URI_TEST");
  }
  await StudyPlan.init(); // build the unique draftKey index before any test relies on it
  return name;
}

export async function disposeTestDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
